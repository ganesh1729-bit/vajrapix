import { describe, expect, it } from 'vitest';
import { extractBitPlane } from '../src/core/forensics/bitPlane';
import { applyEla, jpegDifference, whiteMatte } from '../src/core/forensics/ela';
import { computeFftSpectrum } from '../src/core/forensics/fft2d';
import { createSolidPixels } from './fixtures/syntheticImages';

describe('Error level analysis', () => {
  it('uses an opaque reference without modifying hidden RGB in the input', () => {
    const src = createSolidPixels(2, 1, [0, 255, 0, 128]);
    src.data[3] = 0;
    expect([...whiteMatte(src).data]).toEqual([255, 255, 255, 255, 127, 255, 127, 255]);
    expect(src.data[0]).toBe(0);
    expect(src.data[3]).toBe(0);
  });

  it('computes the absolute JPEG error per channel and saturates high values', () => {
    const source = createSolidPixels(1, 1, [50, 45, 12, 255]);
    const compressed = createSolidPixels(1, 1, [51, 42, 50, 255]);
    expect([...jpegDifference(source, compressed, 10).data]).toEqual([10, 30, 255, 255]);
    expect([...jpegDifference(source, source, 10).data]).toEqual([0, 0, 0, 255]);
    expect(() => jpegDifference(source, { ...compressed, width: 2 }, 10)).toThrow(/align/);
  });

  it('rejects out-of-range quality and gain', async () => {
    const image = createSolidPixels(1, 1, [0, 0, 0, 255]);
    await expect(applyEla(image, 90, 10)).rejects.toThrow(/quality/);
    await expect(applyEla(image, 0.9, 65)).rejects.toThrow(/gain/);
  });
});

it('suppresses false DC peaks from roundoff on a flat colored image', () => {
  const src = createSolidPixels(128, 128, [4, 17, 242, 255]);
  expect(computeFftSpectrum(src).data.every((v, i) => v === (i % 4 === 3 ? 255 : 0))).toBe(true);
});

it('isolates all eight planes on each channel and RGB', () => {
  const src = createSolidPixels(1, 1, [85, 170, 204, 255]);
  for (const bit of [0, 1, 2, 3, 4, 5, 6, 7] as const) {
    const rgb = extractBitPlane(src, bit);
    (['r', 'g', 'b'] as const).forEach((channel, idx) => {
      const expected = src.data[idx]! & (1 << bit) ? 255 : 0;
      expect(rgb.data[idx]).toBe(expected);
      expect([...extractBitPlane(src, bit, channel).data]).toEqual([expected, expected, expected, 255]);
    });
  }
});
