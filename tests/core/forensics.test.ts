import { describe, expect, it } from 'vitest';
import { extractBitPlane } from '../../src/core/forensics/bitPlane';
import { isolateColorChannel } from '../../src/core/forensics/colorChannels';
import { applyClahe, applyLevelsStretch } from '../../src/core/forensics/contrastStretch';
import { computeFftSpectrum, fft1d } from '../../src/core/forensics/fft2d';
import {
  createGradientPixels,
  createSineWavePixels,
  createSolidPixels,
} from '../fixtures/syntheticImages';

describe('extractBitPlane', () => {
  it('exposes a ±1 RGB shift on #FFFFFF as high-contrast 0 vs 255 on bit 0', () => {
    const img = createSolidPixels(2, 1, [255, 255, 255, 255]);
    // Set second pixel to #FEFEFE (254)
    img.data[4] = 254;
    img.data[5] = 254;
    img.data[6] = 254;

    const bit0Rgb = extractBitPlane(img, 0, 'rgb');
    expect(Array.from(bit0Rgb.data)).toEqual([
      255, 255, 255, 255,
      0, 0, 0, 255,
    ]);

    // Higher bit (7) is identical on both pixels
    const bit7 = extractBitPlane(img, 7, 'r');
    expect(bit7.data[0]).toBe(255);
    expect(bit7.data[4]).toBe(255);
  });

  it('isolates individual channel bit planes', () => {
    const img = createSolidPixels(1, 1, [0b00000001, 0b00000010, 0b00000100, 128]);
    expect(extractBitPlane(img, 0, 'r').data.slice(0, 4)).toEqual(
      new Uint8ClampedArray([255, 255, 255, 255])
    );
    expect(extractBitPlane(img, 0, 'g').data.slice(0, 4)).toEqual(
      new Uint8ClampedArray([0, 0, 0, 255])
    );
    expect(extractBitPlane(img, 2, 'b').data.slice(0, 4)).toEqual(
      new Uint8ClampedArray([255, 255, 255, 255])
    );
  });
});

describe('applyLevelsStretch', () => {
  it('stretches [250..255] to separate faint near-white values from #FFFFFF', () => {
    const img = createSolidPixels(3, 1, [255, 255, 255, 255]);
    // Pixel 0 = 250, Pixel 1 = 254 (#FEFEFE), Pixel 2 = 255 (#FFFFFF)
    img.data[0] = 250;
    img.data[1] = 250;
    img.data[2] = 250;
    img.data[4] = 254;
    img.data[5] = 254;
    img.data[6] = 254;

    const out = applyLevelsStretch(img, 250, 255, 1.0);
    expect(out.data[0]).toBe(0);
    expect(out.data[4]).toBe(204);
    expect(out.data[8]).toBe(255);

    // Extreme [254..255] turns #FEFEFE pure black
    const extreme = applyLevelsStretch(img, 254, 255, 1.0);
    expect(extreme.data[4]).toBe(0);
    expect(extreme.data[8]).toBe(255);
  });
});

describe('applyClahe', () => {
  it('handles solid #FFFFFF and #000000 images without NaN or out-of-range values', () => {
    for (const rgba of [
      [255, 255, 255, 255] as const,
      [0, 0, 0, 255] as const,
    ]) {
      const solid = createSolidPixels(32, 32, rgba);
      const out = applyClahe(solid, 25, 8);
      expect(out.width).toBe(32);
      expect(out.height).toBe(32);
      for (let i = 0; i < out.data.length; i += 4) {
        expect(Number.isFinite(out.data[i]!)).toBe(true);
        expect(out.data[i]).toBeGreaterThanOrEqual(0);
        expect(out.data[i]).toBeLessThanOrEqual(255);
        expect(out.data[i + 3]).toBe(255);
      }
    }
  });

  it('produces valid equalized output on gradients and tiny images smaller than grid', () => {
    const grad = createGradientPixels(64, 64);
    const out = applyClahe(grad, 10, 8);
    expect(out.width).toBe(64);
    expect(out.height).toBe(64);
    const min = Math.min(...Array.from(out.data).filter((_, i) => i % 4 === 0));
    const max = Math.max(...Array.from(out.data).filter((_, i) => i % 4 === 0));
    expect(max).toBeGreaterThan(min);

    const tiny = createGradientPixels(3, 3);
    const tinyOut = applyClahe(tiny, 20, 8);
    expect(tinyOut.width).toBe(3);
    expect(tinyOut.height).toBe(3);
    expect(tinyOut.data.every((v) => Number.isFinite(v))).toBe(true);
  });
});

describe('isolateColorChannel', () => {
  it('isolates R, G, B, Rec.709 luminance, chroma-diff, and invert mode', () => {
    const img = createSolidPixels(1, 1, [200, 100, 50, 255]);
    expect(isolateColorChannel(img, 'r').data[0]).toBe(200);
    expect(isolateColorChannel(img, 'g').data[0]).toBe(100);
    expect(isolateColorChannel(img, 'b').data[0]).toBe(50);

    const expectedLum = Math.round(0.2126 * 200 + 0.7152 * 100 + 0.0722 * 50);
    expect(isolateColorChannel(img, 'luminance').data[0]).toBe(expectedLum);
    expect(isolateColorChannel(img, 'luminance', true).data[0]).toBe(255 - expectedLum);

    const subtle = createSolidPixels(1, 1, [255, 255, 250, 255]);
    expect(isolateColorChannel(subtle, 'chroma-diff').data[0]).toBe(80);
  });
});

describe('fft2d', () => {
  it('round-trips 1D forward + inverse FFT and conserves Parseval energy', () => {
    const n = 32;
    const origRe = new Float64Array(n);
    const origIm = new Float64Array(n);
    let timeEnergy = 0;
    for (let i = 0; i < n; i++) {
      const val = Math.sin((2 * Math.PI * 3 * i) / n) + 0.5 * Math.cos((2 * Math.PI * 7 * i) / n);
      origRe[i] = val;
      timeEnergy += val * val;
    }

    const re = origRe.slice();
    const im = origIm.slice();
    fft1d(re, im, false);

    let freqEnergy = 0;
    for (let i = 0; i < n; i++) {
      freqEnergy += re[i]! * re[i]! + im[i]! * im[i]!;
    }
    expect(freqEnergy / n).toBeCloseTo(timeEnergy, 8);

    fft1d(re, im, true);
    for (let i = 0; i < n; i++) {
      expect(re[i]!).toBeCloseTo(origRe[i]!, 8);
      expect(im[i]!).toBeCloseTo(0, 8);
    }
  });

  it('rejects non-power-of-2 1D FFT input and empty 2D FFT images', () => {
    expect(() => fft1d(new Float64Array(6), new Float64Array(6))).toThrow();
    expect(() =>
      computeFftSpectrum({ data: new Uint8ClampedArray(0), width: 0, height: 0 })
    ).toThrow();
  });

  it('outputs zeroed centered spectrum for flat solid images', () => {
    const flat = createSolidPixels(64, 64, [255, 255, 255, 255]);
    const spec = computeFftSpectrum(flat, 'luminance', 1.25, 64);
    expect(spec.width).toBe(64);
    expect(spec.height).toBe(64);
    for (let i = 0; i < spec.data.length; i += 4) {
      expect(spec.data[i]).toBe(0);
      expect(spec.data[i + 3]).toBe(255);
    }
  });

  it('produces conjugate-symmetric centered spectrum peaks for periodic waves', () => {
    const size = 64;
    const freq = 6;
    const wave = createSineWavePixels(size, size, freq, 0);
    const spec = computeFftSpectrum(wave, 'luminance', 1.0, 64);
    const half = size / 2;

    const at = (x: number, y: number): number => spec.data[(y * size + x) * 4]!;
    // Peak spikes sit symmetrically at (half ± freq, half)
    expect(at(half + freq, half)).toBeGreaterThan(200);
    expect(at(half - freq, half)).toBeGreaterThan(200);
    expect(at(half + freq, half)).toBe(at(half - freq, half));
    // Non-peak bin is dark
    expect(at(half + freq + 8, half + 8)).toBeLessThan(30);
  });
});
