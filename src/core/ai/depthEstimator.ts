import type { AiDepthResult } from '../../types/v3';
import { getPipeline, toRawImage, type ImageInput, type ModelOptions, type Progress } from './runtime';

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
  const { pipe, modelId, backend } = await getPipeline('depth', options, emit);
  const { predicted_depth } = await pipe(image);
  const depth = normalizeDepth(predicted_depth.data as Float32Array, image.width, image.height);
  return { ...depth, modelId, backend, durationMs: performance.now() - start };
}
