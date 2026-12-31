import type { AiDepthResult } from '../../types/v3';
import { withPipeline, toRawImage, type ImageInput, type ModelOptions, type Progress } from './runtime';

import { disposeTensors, readOutput } from './tensorOutput';

const inferno = [
  [0, 0, 4], [31, 12, 72], [85, 15, 109], [136, 34, 106], [186, 54, 85],
  [227, 89, 51], [249, 140, 10], [249, 201, 50], [252, 255, 164],
];

export function normalizeDepth(values: ArrayLike<number>, width: number, height: number) {
  if (!values.length || values.length !== width * height) throw new Error('Unexpected depth map dimensions.');
  let minDepth = Infinity, maxDepth = -Infinity;
  for (let i = 0; i < values.length; i++) {
    const value = values[i]!;
    if (!Number.isFinite(value)) throw new Error('Invalid depth prediction.');
    minDepth = Math.min(minDepth, value);
    maxDepth = Math.max(maxDepth, value);
  }
  const normalizedDepth = new Float32Array(values.length);
  const heatmapRgba = new Uint8ClampedArray(values.length * 4);
  const span = maxDepth - minDepth || 1;
  for (let i = 0; i < values.length; i++) {
    const t = (values[i]! - minDepth) / span;
    normalizedDepth[i] = t;
    const p = t * (inferno.length - 1);
    const index = Math.min(Math.floor(p), inferno.length - 2);
    const a = inferno[index]!, b = inferno[index + 1]!;
    for (let c = 0; c < 3; c++) heatmapRgba[4 * i + c] = a[c]! + (p - index) * (b[c]! - a[c]!);
    heatmapRgba[4 * i + 3] = 255;
  }
  return { normalizedDepth, heatmapRgba, minDepth, maxDepth, width, height };
}

/** Mean within a clipped disk. Depth Anything predicts relative inverse depth (larger is nearer). */
export function sampleRelativeDepth(
  result: Pick<AiDepthResult, 'normalizedDepth' | 'width' | 'height'>, xPx: number, yPx: number, radiusPx = 0,
) {
  const { normalizedDepth, width, height } = result;
  if (![xPx, yPx, radiusPx].every(Number.isFinite) || radiusPx < 0
    || xPx < 0 || yPx < 0 || xPx >= width || yPx >= height) throw new RangeError('Invalid depth sample.');
  const x = Math.floor(xPx), y = Math.floor(yPx), r = Math.floor(radiusPx);
  let sum = 0, count = 0;
  for (let row = Math.max(0, y - r); row <= Math.min(height - 1, y + r); row++) {
    for (let col = Math.max(0, x - r); col <= Math.min(width - 1, x + r); col++) {
      if ((col - x) ** 2 + (row - y) ** 2 > radiusPx ** 2) continue;
      sum += normalizedDepth[row * width + col]!;
      count++;
    }
  }
  return sum / count;
}

export async function runDepthEstimation(input: ImageInput, options: ModelOptions = {}, emit?: Progress): Promise<AiDepthResult> {
  const start = performance.now();
  const image = await toRawImage(input);
  const { values, dims, modelId, backend } = await withPipeline('depth', options, emit, async ({ pipe, modelId, backend }) => {
    const inputs = await pipe.processor([image]);
    try {
      const outputs = await pipe.model(inputs);
      try {
        return { ...await readOutput(outputs.predicted_depth, 'depth'), modelId, backend };
      } finally {
        disposeTensors(outputs);
      }
    } finally {
      disposeTensors(inputs);
    }
  });
  const { width, height } = image;
  const map = resizeDepth(values, dims.at(-1)!, dims.at(-2)!, width, height);
  return { ...normalizeDepth(map, width, height), modelId, backend, durationMs: performance.now() - start };
}

// Bilinear sampling at pixel centers, without a second full-resolution ORT tensor.
function resizeDepth(src: Float32Array | Float64Array, w: number, h: number, width: number, height: number) {
  if (w === width && h === height) return src;
  const out = src instanceof Float64Array ? new Float64Array(width * height) : new Float32Array(width * height);
  for (let y = 0; y < height; y++) {
    const sy = Math.max(0, (y + 0.5) * h / height - 0.5);
    const row = Math.floor(sy), dy = sy - row;
    const top = row * w, bottom = Math.min(row + 1, h - 1) * w;
    for (let x = 0; x < width; x++) {
      const sx = Math.max(0, (x + 0.5) * w / width - 0.5);
      const left = Math.floor(sx), right = Math.min(left + 1, w - 1), dx = sx - left;
      const a = src[top + left]! * (1 - dx) + src[top + right]! * dx;
      const b = src[bottom + left]! * (1 - dx) + src[bottom + right]! * dx;
      out[y * width + x] = a * (1 - dy) + b * dy;
    }
  }
  return out;
}
