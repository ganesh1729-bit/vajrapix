import { describe, expect, it } from 'vitest';
import { redactPixels } from '../src/core/redaction/redactPixels';
import { decodeExactPng, encodeExactPng } from '../src/core/watermark/exactPng';
import { analyzeOpticalMetadata } from '../src/core/forensics/opticalAnalysis';
import { calculateFieldOfView, DISTANCE_REFERENCE_PRESETS, estimateDistance } from '../src/core/forensics/distanceMath';
import { createGradientPixels, createMockMetadata, createSolidPixels } from './fixtures/syntheticImages';

describe('redactPixels', () => {
  it('F4 samples the centers covered by a fractional SVG brush path', () => {
    const { pixels } = redactPixels(createSolidPixels(9, 9), [{
      tool: 'blackout-brush', fillColor: '000', radius: 1,
      points: [{ x: 2.25, y: 2.25 }, { x: 6, y: 2.25 }],
    }]);
    expect([1, 2, 3].map(y => pixels.data[4 * (9 * y + 4)])).toEqual([0, 0, 255]);
  });

  it('overwrites every channel in overlapping rectangles and connected round brush strokes', () => {
    const source = createSolidPixels(12, 10, [100, 110, 120, 0]);
    const before = source.data.slice();
    const { pixels, report } = redactPixels(source, [
      { tool: 'blackout-rect', rect: { x: -2, y: 1, width: 7, height: 4 }, fillColor: '#012345' },
      { tool: 'blackout-brush', points: [{ x: 3, y: 3 }, { x: 9, y: 3 }, { x: 9, y: 7 }],
        radius: 2, fillColor: '#abc' },
      { tool: 'blackout-rect', rect: { x: 12, y: 2, width: 3, height: 3 }, fillColor: '#000' },
    ]);
    let count = 0;
    for (let i = 0; i < 120; i++) {
      const x = i % 12;
      const y = Math.floor(i / 12);
      const rect = x < 5 && y >= 1 && y < 5;
      const cx = x + 0.5, cy = y + 0.5;
      const brush = Math.hypot(Math.max(3 - cx, 0, cx - 9), cy - 3) <= 2 ||
        Math.hypot(cx - 9, Math.max(3 - cy, 0, cy - 7)) <= 2;
      if (brush || rect) count++;
      expect([...pixels.data.slice(i * 4, i * 4 + 4)]).toEqual(
        brush ? [170, 187, 204, 255] : rect ? [1, 35, 69, 255] : [100, 110, 120, 0]);
    }
    expect(source.data).toEqual(before);
    expect(report).toEqual({ appliedCount: 2, redactedPixels: count,
      coveragePercent: count * 100 / 120, irreversible: true });
  });

  it('F1 excludes hidden RGB from exported blocks and blacks out singleton edges', () => {
    const source = createSolidPixels(9, 9, [255, 0, 0, 0]);
    source.data.set([37, 91, 177, 0], 320);
    for (let y = 0; y < 4; y++) for (let x = 0; x < 8; x++)
      source.data.set([0, 0, 255, 255], 4 * (y * 9 + x));
    const { pixels, report } = redactPixels(source, [
      { tool: 'pixelate-rect', rect: { x: 0, y: 0, width: 9, height: 9 }, blockSize: 8 },
    ]);
    const { data } = decodeExactPng(encodeExactPng(pixels))!;
    expect([...data.slice(0, 4)]).toEqual([0, 0, 255, 128]);
    expect([...data.slice(32, 36)]).toEqual([0, 0, 0, 0]);
    expect([...data.slice(-4)]).toEqual([0, 0, 0, 255]);
    expect(report).toMatchObject({ coveragePercent: 100, irreversible: false });
  });

  it('averages opacity-weighted colors across touched blocks including clipped edges', () => {
    const source = createGradientPixels(18, 10);
    for (let i = 0; i < 180; i++) source.data[i * 4 + 3] = i;
    const { pixels, report } = redactPixels(source, [
      { tool: 'pixelate-rect', rect: { x: -3, y: -3, width: 4, height: 4 }, blockSize: 1 },
      { tool: 'pixelate-brush', points: [{ x: 18, y: 9 }], radius: 1, blockSize: 8 },
    ]);
    expect(report.redactedPixels).toBe(68);
    expect(report.appliedCount).toBe(2);
    for (let i = 0; i < 180; i++) {
      const x = i % 18;
      const y = Math.floor(i / 18);
      const expected = x < 8 && y < 8 ? [54, 139, 83, 67]
        : x >= 16 && y >= 8 ? [248, 242, 245, 170]
        : [...source.data.slice(i * 4, i * 4 + 4)];
      expect([...pixels.data.slice(i * 4, i * 4 + 4)]).toEqual(expected);
    }
  });

  it('preserves solid fills when masks overlap', () => {
    const { pixels } = redactPixels(createGradientPixels(8, 8), [
      { tool: 'blackout-brush', points: [{ x: 0, y: 0 }], radius: 1, fillColor: '#000' },
      { tool: 'pixelate-brush', points: [{ x: -5, y: 2 }, { x: 20, y: 5 }], radius: 1, blockSize: 8 },
    ]);
    expect([...pixels.data.slice(0, 4)]).toEqual([0, 0, 0, 255]);
    expect([...pixels.data.slice(-4)]).toEqual([128, 128, 128, 255]);
  });
});

describe('optical metadata', () => {
  const encoder = new TextEncoder();
  it('normalizes camera readings and finds GDepth across a scan boundary', () => {
    const metadata = createMockMetadata({ rawTags: {
      FocalLength: [125, 10], 'exif.FocalLengthIn35mmFormat': '50 mm', DigitalZoomRatio: '2/1',
      FNumber: 'f/2.8', ISO: '320', ExposureTime: '1/125 s', LensModel: ' Prime\0 ',
    } });
    const bytes = encoder.encode(' '.repeat(65532) + '<x GDepth:Data="abcd"/>');
    const report = analyzeOpticalMetadata(metadata, bytes.buffer);
    expect(report).toMatchObject({ focalLengthMm: 12.5, focalLength35mm: 50, estimatedCropFactor: 4,
      aperture: 2.8, exposureTime: 0.008, iso: 320, lensModel: 'Prime', digitalZoomRatio: 2,
      hasEmbeddedDepthMap: true, depthMapSource: 'gdepth-xmp' });
    expect(report.notes).toContain('~2.0x digital zoom applied');
  });

  it.each(['', 'MPF\0', 'GDepth:Dat', 'random bytes', '\xff\xd8\xff'])('handles incomplete data %s', raw => {
    const meta = createMockMetadata({ rawTags: { FocalLength: '1/0', FocalLength35mm: 50 } });
    expect(analyzeOpticalMetadata(meta, encoder.encode(raw))).toMatchObject({
      estimatedCropFactor: null, hasEmbeddedDepthMap: false, depthMapSource: 'none',
    });
  });

  it.each(['urn:com:apple:photo:aux:depth', 'urn:com:apple:photo:aux:disparity', 'MPF:DepthMap'])(
    'detects auxiliary marker %s', marker => {
      expect(analyzeOpticalMetadata(createMockMetadata(), encoder.encode(marker)).depthMapSource)
        .toBe('apple-portrait-mpf');
    });
});

describe('distance estimates', () => {
  const input = { focalLength35mm: 50, imageHeightPx: 1000, subjectHeightPx: 500, realHeightMeters: 2 };
  it('uses the equivalent sensor axis and reports both angles', () => {
    const result = estimateDistance(input);
    expect(result.distanceMeters).toBeCloseTo(200 / 24);
    expect(result.distanceFeet).toBeCloseTo(27.34);
    expect(result.fieldOfViewDeg).toBeCloseTo(26.99);
    expect(result.confidence).toBe('high');
    const portrait = estimateDistance({ ...input, orientation: 'portrait' });
    expect(portrait.distanceMeters).toBeCloseTo(200 / 36);
    expect(portrait.fieldOfViewDeg).toBeCloseTo(39.60);
    expect(calculateFieldOfView(50).horizontalDeg).toBe(portrait.fieldOfViewDeg);
    expect(DISTANCE_REFERENCE_PRESETS['a4-page']).toBe(0.297);
    expect(estimateDistance({ ...input, subjectHeightPx: 10 }).confidence).toBe('low');
  });

  it.each(Object.keys(input))('rejects invalid %s', key => {
    for (const value of [0, -1, Infinity, NaN]) {
      expect(() => estimateDistance({ ...input, [key]: value })).toThrow(RangeError);
    }
    expect(() => estimateDistance({ ...input, subjectHeightPx: 1001 })).toThrow(RangeError);
  });
});
