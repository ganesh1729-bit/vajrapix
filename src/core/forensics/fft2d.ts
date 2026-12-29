import type { RawPixelBuffer } from '../../types/image';

/**
 * In-place iterative Radix-2 Cooley-Tukey 1D FFT.
 * `real.length` MUST be a power of 2 and equal to `imag.length`.
 */
export function fft1d(
  real: Float64Array,
  imag: Float64Array,
  inverse = false
): void {
  const n = real.length;
  if (n !== imag.length || n === 0 || (n & (n - 1)) !== 0) {
    throw new Error(`fft1d requires power-of-2 equal-length arrays (got ${n}).`);
  }

  // Bit-reversal permutation
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; (j & bit) !== 0; bit >>= 1) {
      j ^= bit;
    }
    j ^= bit;
    if (i < j) {
      const tr = real[i]!;
      real[i] = real[j]!;
      real[j] = tr;

      const ti = imag[i]!;
      imag[i] = imag[j]!;
      imag[j] = ti;
    }
  }

  // Butterfly passes
  const dir = inverse ? 1 : -1;
  for (let size = 2; size <= n; size <<= 1) {
    const half = size >> 1;
    const angle = (dir * 2 * Math.PI) / size;
    const wStepRe = Math.cos(angle);
    const wStepIm = Math.sin(angle);

    for (let start = 0; start < n; start += size) {
      let wRe = 1;
      let wIm = 0;
      for (let k = 0; k < half; k++) {
        const evenIdx = start + k;
        const oddIdx = evenIdx + half;

        const oddRe = real[oddIdx]!;
        const oddIm = imag[oddIdx]!;
        const tRe = wRe * oddRe - wIm * oddIm;
        const tIm = wRe * oddIm + wIm * oddRe;

        real[oddIdx] = real[evenIdx]! - tRe;
        imag[oddIdx] = imag[evenIdx]! - tIm;
        real[evenIdx] = real[evenIdx]! + tRe;
        imag[evenIdx] = imag[evenIdx]! + tIm;

        const nextWRe = wRe * wStepRe - wIm * wStepIm;
        wIm = wRe * wStepIm + wIm * wStepRe;
        wRe = nextWRe;
      }
    }
  }

  if (inverse) {
    for (let i = 0; i < n; i++) {
      real[i] = real[i]! / n;
      imag[i] = imag[i]! / n;
    }
  }
}

function highestPowerOf2(n: number): number {
  let p = 1;
  while (p * 2 <= n) p *= 2;
  return p;
}

function sampleChannel(
  data: Uint8ClampedArray,
  idx: number,
  channel: 'r' | 'g' | 'b' | 'luminance'
): number {
  if (channel === 'r') return data[idx]!;
  if (channel === 'g') return data[idx + 1]!;
  if (channel === 'b') return data[idx + 2]!;
  return 0.2126 * data[idx]! + 0.7152 * data[idx + 1]! + 0.0722 * data[idx + 2]!;
}

/**
 * Computes the centered 2D FFT log-magnitude spectrum to reveal frequency-domain
 * blind watermarks and periodic synthetic patterns.
 */
export function computeFftSpectrum(
  src: RawPixelBuffer,
  channel: 'r' | 'g' | 'b' | 'luminance' = 'luminance',
  boost = 1.25,
  maxSize = 512
): RawPixelBuffer {
  if (src.width <= 0 || src.height <= 0) {
    throw new Error('Cannot compute FFT spectrum on empty image dimensions.');
  }

  const cap = highestPowerOf2(Math.max(64, Math.min(1024, maxSize)));
  const minDim = Math.min(src.width, src.height);
  const size = Math.min(cap, Math.max(64, highestPowerOf2(minDim)));

  const real = new Float64Array(size * size);
  const imag = new Float64Array(size * size);

  // Center-crop if larger than working size (preserves exact pixel frequency spacing)
  // or nearest-neighbor sample if source is smaller than 64px.
  const useCrop = src.width >= size && src.height >= size;
  const cropX = Math.floor((src.width - size) / 2);
  const cropY = Math.floor((src.height - size) / 2);

  let mean = 0;
  for (let y = 0; y < size; y++) {
    const sy = useCrop
      ? cropY + y
      : Math.min(src.height - 1, Math.floor((y * src.height) / size));
    for (let x = 0; x < size; x++) {
      const sx = useCrop
        ? cropX + x
        : Math.min(src.width - 1, Math.floor((x * src.width) / size));
      const val = sampleChannel(src.data, (sy * src.width + sx) * 4, channel);
      real[y * size + x] = val;
      mean += val;
    }
  }

  // Subtract DC mean to prevent a blinding center dot from washing out watermark peaks
  mean /= size * size;
  for (let i = 0; i < real.length; i++) {
    real[i] = real[i]! - mean;
  }

  // 1. Row-wise 1D FFT
  const rowRe = new Float64Array(size);
  const rowIm = new Float64Array(size);
  for (let y = 0; y < size; y++) {
    const offset = y * size;
    rowRe.set(real.subarray(offset, offset + size));
    rowIm.fill(0);
    fft1d(rowRe, rowIm, false);
    real.set(rowRe, offset);
    imag.set(rowIm, offset);
  }

  // 2. Column-wise 1D FFT
  const colRe = new Float64Array(size);
  const colIm = new Float64Array(size);
  for (let x = 0; x < size; x++) {
    for (let y = 0; y < size; y++) {
      const idx = y * size + x;
      colRe[y] = real[idx]!;
      colIm[y] = imag[idx]!;
    }
    fft1d(colRe, colIm, false);
    for (let y = 0; y < size; y++) {
      const idx = y * size + x;
      real[idx] = colRe[y]!;
      imag[idx] = colIm[y]!;
    }
  }

  // 3. Log-magnitude with fftshift (quadrant swap puts DC at center)
  const half = size >> 1;
  const mags = new Float64Array(size * size);
  let maxMag = 0;

  for (let y = 0; y < size; y++) {
    const sy = (y + half) % size;
    for (let x = 0; x < size; x++) {
      const sx = (x + half) % size;
      const idx = y * size + x;
      // Avoid normalizing accumulated mean subtraction error into a false peak.
      const logMag = idx === 0 ? 0 : Math.log1p(Math.hypot(real[idx]!, imag[idx]!));
      mags[sy * size + sx] = logMag;
      if (logMag > maxMag) maxMag = logMag;
    }
  }

  // 4. Normalize to RGBA image
  const out = new Uint8ClampedArray(size * size * 4);
  const scale = maxMag > 0 ? (255 * Math.max(0.2, boost)) / maxMag : 0;

  for (let p = 0, o = 0; p < mags.length; p++, o += 4) {
    const v = Math.min(255, Math.round(mags[p]! * scale));
    out[o] = v;
    out[o + 1] = v;
    out[o + 2] = v;
    out[o + 3] = 255;
  }

  return { data: out, width: size, height: size };
}
