import { describe, expect, it } from 'vitest';
import { parseImageMetadata } from '../../src/core/metadata/exifParser';
import { scorePrivacyRisk } from '../../src/core/metadata/riskScorer';
import {
  buildLeakyPngWithText,
  buildMinimalCleanPng,
  buildSyntheticPng,
  createMockMetadata,
  makeIhdrChunk,
  makePngChunk,
} from '../fixtures/syntheticImages';

describe('parseImageMetadata', () => {
  it('detects clean PNG with zero privacy entries', async () => {
    const meta = await parseImageMetadata(buildMinimalCleanPng());
    expect(meta.format).toBe('png');
    expect(meta.totalTagCount).toBe(0);
    expect(meta.gps).toBeUndefined();
    expect(meta.thumbnail).toBeUndefined();
    expect(meta.binaryChunks.filter((c) => c.isPrivacyMetadata)).toHaveLength(0);
  });

  it('surfaces raw PNG tEXt metadata chunks even without EXIF', async () => {
    const png = buildLeakyPngWithText('parameters', 'prompt: secret corporate mockup');
    const meta = await parseImageMetadata(png);

    expect(meta.format).toBe('png');
    expect(meta.totalTagCount).toBeGreaterThanOrEqual(1);
    expect(meta.entries.some((e) => e.value.includes('secret corporate mockup'))).toBe(true);
    expect(meta.entries.every((e) => e.isSensitive)).toBe(true);
  });

  it('handles unknown/malformed binary buffers without throwing', async () => {
    const meta = await parseImageMetadata(new Uint8Array([1, 2, 3, 4, 5]));
    expect(meta.format).toBe('unknown');
    expect(meta.totalTagCount).toBe(0);
    expect(meta.binaryChunks).toEqual([]);
  });

  it('detects WebP container magic signature cleanly', async () => {
    const webp = new Uint8Array([
      0x52, 0x49, 0x46, 0x46, 0x10, 0x00, 0x00, 0x00,
      0x57, 0x45, 0x42, 0x50,
    ]);
    const meta = await parseImageMetadata(webp);
    expect(meta.format).toBe('webp');
  });

  it('scores zTXt-only PNG (no preview entry) as caution rather than safe', async () => {
    const png = buildSyntheticPng([
      makeIhdrChunk(1, 1),
      makePngChunk('zTXt', new Uint8Array([0x4b, 0x00, 0x00, 0x78, 0x9c])),
      makePngChunk('IEND', new Uint8Array(0)),
    ]);
    const meta = await parseImageMetadata(png);
    const risk = scorePrivacyRisk(meta);

    expect(risk.findings.some((f) => f.id === 'embedded-text-chunks')).toBe(true);
    expect(risk.level).toBe('caution');
    expect(risk.score).toBe(10);
  });
});

describe('scorePrivacyRisk', () => {
  it('returns safe with score 0 for completely clean metadata', () => {
    const report = scorePrivacyRisk(createMockMetadata());
    expect(report.level).toBe('safe');
    expect(report.score).toBe(0);
    expect(report.findings).toEqual([]);
  });

  it('scores GPS + leaked thumbnail + serial as high and clamps score to 100', () => {
    const report = scorePrivacyRisk(
      createMockMetadata({
        gps: {
          latitude: 0,
          longitude: 0,
          googleMapsUrl: 'https://www.google.com/maps?q=0.000000,0.000000',
        },
        thumbnail: {
          bytes: new Uint8Array([0xff, 0xd8]),
          mimeType: 'image/jpeg',
          sizeBytes: 512,
          width: 160,
          height: 120,
        },
        device: 'Apple iPhone 15 Pro',
        rawTags: { BodySerialNumber: 'SN-123456' },
        totalTagCount: 4,
      })
    );

    expect(report.level).toBe('high');
    expect(report.score).toBe(100);
    expect(report.findings.some((f) => f.id === 'gps-location')).toBe(true);
    expect(report.findings.some((f) => f.id === 'leaked-thumbnail')).toBe(true);
    expect(report.findings.some((f) => f.id === 'hardware-serial')).toBe(true);
  });

  it('scores device + date only as caution', () => {
    const report = scorePrivacyRisk(
      createMockMetadata({
        device: 'Google Pixel 9',
        dateTaken: '2026-12-28T10:00:00.000Z',
        totalTagCount: 2,
      })
    );

    expect(report.level).toBe('caution');
    expect(report.score).toBe(27);
    expect(report.findings.map((f) => f.id)).toEqual([
      'device-fingerprint',
      'capture-timestamp',
    ]);
  });

  it('ignores whitespace-only serial and identity tags', () => {
    const report = scorePrivacyRisk(
      createMockMetadata({
        rawTags: {
          SerialNumber: '   ',
          Artist: '\t\n',
        },
        software: 'GIMP 2.10',
        totalTagCount: 1,
      })
    );

    expect(report.findings.some((f) => f.id === 'hardware-serial')).toBe(false);
    expect(report.findings.some((f) => f.id === 'owner-identity')).toBe(false);
    expect(report.findings.some((f) => f.id === 'software-trace')).toBe(true);
    expect(report.level).toBe('caution');
    expect(report.score).toBe(8);
  });
});
