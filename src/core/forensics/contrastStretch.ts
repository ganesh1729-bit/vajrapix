import type { RawPixelBuffer } from '../../types/image';

/**
 * Extreme Levels stretching: maps [blackPoint..whitePoint] -> [0..255] with gamma.
 * Setting blackPoint=250, whitePoint=255 maps 254 and 255 to 204 and 255.
 */
export function applyLevelsStretch(
  src: RawPixelBuffer,
  blackPoint: number,
  whitePoint: number,
  gamma = 1.0
): RawPixelBuffer {
  const bp = Math.max(0, Math.min(254, Math.round(blackPoint)));
  const wp = Math.max(bp + 1, Math.min(255, Math.round(whitePoint)));
  const invGamma = 1 / Math.max(0.1, Math.min(5.0, gamma));
  const range = wp - bp;

  // Precompute 256-entry LUT for near-instant execution on 12MP+ photos
  const lut = new Uint8ClampedArray(256);
  for (let v = 0; v < 256; v++) {
    if (v <= bp) {
      lut[v] = 0;
    } else if (v >= wp) {
      lut[v] = 255;
    } else {
      const norm = (v - bp) / range;
      lut[v] = Math.round(Math.pow(norm, invGamma) * 255);
    }
  }

  const { data, width, height } = src;
  const out = new Uint8ClampedArray(data.length);
  for (let i = 0; i < data.length; i += 4) {
    out[i] = lut[data[i]!]!;
    out[i + 1] = lut[data[i + 1]!]!;
    out[i + 2] = lut[data[i + 2]!]!;
    out[i + 3] = 255;
  }

  return { data: out, width, height };
}

/**
 * Contrast-Limited Adaptive Histogram Equalization (CLAHE) with bilinear tile
 * interpolation. Exposes ~1% opacity corporate UI watermarks across mixed backgrounds.
 */
export function applyClahe(
  src: RawPixelBuffer,
  clipLimit = 20.0,
  tileGridSize = 8
): RawPixelBuffer {
  const { data, width, height } = src;
  const grid = Math.min(width, height, Math.max(2, Math.min(16, Math.round(tileGridSize))));
  const clip = Math.max(1.0, Math.min(100.0, clipLimit));

  // 1. Convert to grayscale luminance buffer
  const pixelCount = width * height;
  const gray = new Uint8Array(pixelCount);
  for (let p = 0, i = 0; p < pixelCount; p++, i += 4) {
    gray[p] = Math.round(
      0.2126 * data[i]! + 0.7152 * data[i + 1]! + 0.0722 * data[i + 2]!
    );
  }

  // 2. Build clipped & redistributed CDF lookup table per tile
  const tileW = width / grid;
  const tileH = height / grid;
  const cdfs: Uint8Array[] = new Array(grid * grid);

  for (let ty = 0; ty < grid; ty++) {
    const y0 = Math.floor(ty * tileH);
    const y1 = ty === grid - 1 ? height : Math.floor((ty + 1) * tileH);

    for (let tx = 0; tx < grid; tx++) {
      const x0 = Math.floor(tx * tileW);
      const x1 = tx === grid - 1 ? width : Math.floor((tx + 1) * tileW);

      const hist = new Int32Array(256);
      let count = 0;
      for (let y = y0; y < y1; y++) {
        const rowOffset = y * width;
        for (let x = x0; x < x1; x++) {
          hist[gray[rowOffset + x]!]!++;
          count++;
        }
      }

      if (count === 0) {
        const identity = new Uint8Array(256);
        for (let b = 0; b < 256; b++) identity[b] = b;
        cdfs[ty * grid + tx] = identity;
        continue;
      }

      // Clip histogram and redistribute excess uniformly
      const maxBinCount = Math.max(1, Math.round((clip * count) / 256));
      let excess = 0;
      for (let b = 0; b < 256; b++) {
        if (hist[b]! > maxBinCount) {
          excess += hist[b]! - maxBinCount;
          hist[b] = maxBinCount;
        }
      }

      const avgInc = Math.floor(excess / 256);
      const remainder = excess - avgInc * 256;
      for (let b = 0; b < 256; b++) hist[b]! += avgInc;
      // Spread the remainder across the full range to avoid biasing shadows.
      for (let j = 0; j < remainder; j++) hist[Math.floor((j + 0.5) * 256 / remainder)]!++;

      // Build normalized CDF LUT
      const cdf = new Uint8Array(256);
      let cumulative = 0;
      const scale = 255 / count;
      for (let b = 0; b < 256; b++) {
        cumulative += hist[b]!;
        cdf[b] = Math.min(255, Math.round(cumulative * scale));
      }
      cdfs[ty * grid + tx] = cdf;
    }
  }

  // 3. Bilinearly interpolate each pixel across its 4 surrounding tile centers
  const out = new Uint8ClampedArray(data.length);
  for (let y = 0; y < height; y++) {
    const gy = (y + 0.5) / tileH - 0.5;
    const ty0 = Math.max(0, Math.min(grid - 1, Math.floor(gy)));
    const ty1 = Math.min(grid - 1, ty0 + 1);
    const wy = ty0 === ty1 ? 0 : Math.max(0, Math.min(1, gy - ty0));

    const rowOffset = y * width;
    for (let x = 0; x < width; x++) {
      const gx = (x + 0.5) / tileW - 0.5;
      const tx0 = Math.max(0, Math.min(grid - 1, Math.floor(gx)));
      const tx1 = Math.min(grid - 1, tx0 + 1);
      const wx = tx0 === tx1 ? 0 : Math.max(0, Math.min(1, gx - tx0));

      const v = gray[rowOffset + x]!;
      const c00 = cdfs[ty0 * grid + tx0]![v]!;
      const c10 = cdfs[ty0 * grid + tx1]![v]!;
      const c01 = cdfs[ty1 * grid + tx0]![v]!;
      const c11 = cdfs[ty1 * grid + tx1]![v]!;

      const top = c00 + (c10 - c00) * wx;
      const bottom = c01 + (c11 - c01) * wx;
      const eq = Math.round(top + (bottom - top) * wy);

      const outIdx = (rowOffset + x) * 4;
      out[outIdx] = eq;
      out[outIdx + 1] = eq;
      out[outIdx + 2] = eq;
      out[outIdx + 3] = 255;
    }
  }

  return { data: out, width, height };
}
