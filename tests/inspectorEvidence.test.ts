import { normalizeTag } from '../src/core/metadata/tagReader';
import { describe, expect, it } from 'vitest';
import { zlibSync } from 'fflate';
import { buildEvidence } from '../src/core/metadata/evidence';
import { parseImageMetadata } from '../src/core/metadata/exifParser';
import { scorePrivacyRisk } from '../src/core/metadata/riskScorer';
import { filenameEvidence } from '../src/core/metadata/filename';
import { buildSyntheticJpeg, buildSyntheticPng, makeJpegSegment, makePngChunk, makeIhdrChunk, createMockMetadata } from './fixtures/syntheticImages';

const text = (s: string) => new TextEncoder().encode(s);
const join = (...parts: Uint8Array[]) => new Uint8Array(parts.flatMap(p => [...p]));
const png = (...parts: Uint8Array[]) => buildSyntheticPng([makeIhdrChunk(1, 1), ...parts, makePngChunk('IEND', new Uint8Array())]);

describe('Inspector evidence', () => {
  it('retains numeric EXIF values when normalizing typed arrays for JSON', () => {
    expect(normalizeTag('BitsPerSample', new Uint16Array([8,8,8]))).toEqual([8,8,8]);
    expect(normalizeTag('nested', { offsets: new Uint32Array([4096]) })).toEqual({ offsets: [4096] });
  });

  it('walks past embedded EOI, stuffed bytes, restart markers and multiple scans', async () => {
    const image = buildSyntheticJpeg([
      makeJpegSegment(0xfe, new Uint8Array([255,217])),
      makeJpegSegment(0xdb, new Uint8Array([0, ...Array(64).fill(1)])),
      makeJpegSegment(0xc2, new Uint8Array([8,0,10,0,20,3,1,34,0,2,17,1,3,17,1])),
      new Uint8Array([255,218,0,2,10,255,0,217,255,208,1]),
    ]);
    const bytes = join(image, text('\0\0\0\x18ftypmp42'));
    const meta = await parseImageMetadata(bytes);
    const report = buildEvidence(bytes.buffer, '', meta);
    expect(meta.binaryChunks.filter(c => c.type.startsWith('SOS'))).toHaveLength(2);
    expect(report.jpeg).toMatchObject({ quality: 100, subsampling: '4:2:0', bitDepth: 8, bpp: image.length*8/200 });
    expect(report.trailing).toMatchObject({ offset: image.length, bytes: 12 });
    expect(report.trailing?.kind).toContain('MP4');
    expect(report.anatomy.reduce((sum, part) => sum+part.bytes, 0)).toBe(bytes.length);
  });

  it('reports compressed text, international workflows, credentials and appended ZIP', async () => {
    const image = png(
      makePngChunk('zTXt', join(text('parameters\0\0'), zlibSync(text('steps: 32')))),
      makePngChunk('iTXt', join(text('workflow\0\x01\0en\0workflow\0'), zlibSync(text('猫')))),
      makePngChunk('caBX', text('jumb')),
    );
    const bytes = join(image, text('PK\x03\x04'));
    const meta = await parseImageMetadata(bytes);
    const report = buildEvidence(bytes.buffer, '', meta);
    expect(meta.entries.map(e => e.value)).toContain('workflow: 猫');
    expect(meta.entries.map(e => e.value)).toContain('parameters: steps: 32');
    expect(report.aiMarkers).toHaveLength(3);
    expect(report.trailing?.kind).toContain('ZIP');
    expect(scorePrivacyRisk(meta).level).toBe('caution');
  });

  it('excludes JFIF structural data from privacy counts', async () => {
    const bytes = buildSyntheticJpeg([makeJpegSegment(0xe0, text('JFIF\0\x01\x01\0\0\x01\0\x01\0\0'))]);
    const meta = await parseImageMetadata(bytes);
    expect(Object.keys(meta.rawTags).some(key => key.startsWith('jfif.'))).toBe(true);
    expect(meta.totalTagCount).toBe(0);
  });

  it('reads TIFF device tags from PNG and RIFF sidecars, respecting odd-byte padding', async () => {
    const tiff = join(text('II'),new Uint8Array([42,0,8,0,0,0,1,0,15,1,2,0,6,0,0,0,26,0,0,0,0,0,0,0]),text('Canon\0'));
    const chunk = (tag: string, data: Uint8Array) => join(text(tag),new Uint8Array([data.length,0,0,0]),data,new Uint8Array(data.length % 2));
    const body = join(text('WEBP'),chunk('VP8L',new Uint8Array([47,0,0,0,0])),chunk('EXIF',tiff),chunk('XMP ',text('GCamera:MotionPhoto')));
    const webp = join(text('RIFF'),new Uint8Array([body.length,0,0,0]),body);
    const meta = await parseImageMetadata(webp);
    expect(meta.binaryChunks.map(c => c.type)).toEqual(['VP8L','EXIF','XMP ']);
    expect(meta.device).toBe('Canon');
    expect((await parseImageMetadata(png(makePngChunk('eXIf', tiff)))).device).toBe('Canon');
  });

  it('requires UTC evidence for local timestamp inference and handles date rollover', () => {
    const file = 'IMG_20260724_103320367_HDR.jpg';
    expect(filenameEvidence(file, createMockMetadata({dateTaken: '2026:07:24 05:03:20'})).timezone).toBeUndefined();
    expect(filenameEvidence(file, createMockMetadata({dateTaken: '2026-07-24T05:03:20Z'})).timezone).toContain('UTC+05:30');
    expect(filenameEvidence('PXL_20260723_233320.jpg', createMockMetadata({
      rawTags: { GPSDateStamp: '2026:07:24', GPSTimeStamp: [5,3,20] },
    })).timezone).toContain('UTC-05:30');
  });
});
