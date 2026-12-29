import { describe, expect, it } from 'vitest';
import { isJpeg, parseJpegSegments } from '../../src/core/binary/jpegSegments';
import { buildSyntheticJpeg, makeJpegSegment } from '../fixtures/syntheticImages';

describe('jpegSegments', () => {
  it('detects valid JPEG SOI markers and rejects non-JPEGs', () => {
    expect(isJpeg(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe(true);
    expect(isJpeg(new Uint8Array([0xff]))).toBe(false);
    expect(isJpeg(new Uint8Array([137, 80, 78, 71]))).toBe(false);
  });

  it('parses APP0, APP1, APP14, COM, and SOS with accurate privacy flags', () => {
    const enc = new TextEncoder();
    const jpeg = buildSyntheticJpeg([
      makeJpegSegment(0xe0, enc.encode('JFIF\0\x01\x01\0\0\x01\0\x01\0\0')),
      makeJpegSegment(0xe1, enc.encode('Exif\0\0GPS metadata')),
      makeJpegSegment(0xee, enc.encode('Adobe\0d\0\0\0\0\x01')),
      makeJpegSegment(0xfe, enc.encode('Camera note comment')),
    ]);

    const segments = parseJpegSegments(jpeg);
    expect(segments.map((s) => s.type)).toEqual([
      'APP0 (JFIF)',
      'APP1 (EXIF/XMP)',
      'APP14 (Adobe)',
      'COM (Comment)',
      'SOS (Image Data)',
    ]);

    expect(segments[0]?.isPrivacyMetadata).toBe(false);
    expect(segments[1]?.isPrivacyMetadata).toBe(true);
    expect(segments[1]?.preview).toContain('Exif');
    expect(segments[2]?.isPrivacyMetadata).toBe(false);
    expect(segments[3]?.isPrivacyMetadata).toBe(true);
    expect(segments[3]?.preview).toContain('Camera note comment');
    expect(segments[4]?.isPrivacyMetadata).toBe(false);
  });

  it('flags nonstandard APP0 and APP14 content including incomplete headers', () => {
    const image = buildSyntheticJpeg([
      makeJpegSegment(0xe0, new Uint8Array(14)),
      makeJpegSegment(0xee, new Uint8Array(12)),
      makeJpegSegment(0xe0, new TextEncoder().encode('JFIF\0')),
      makeJpegSegment(0xee, new TextEncoder().encode('Adobe')),
    ]);
    expect(parseJpegSegments(image).filter(c => c.isPrivacyMetadata)).toHaveLength(4);
  });

  it('skips multiple 0xFF padding bytes and byte-stuffed 0xFF 0x00 safely', () => {
    const enc = new TextEncoder();
    const stuffed = new Uint8Array([0xff, 0x00]);
    const jpeg = buildSyntheticJpeg(
      [stuffed, makeJpegSegment(0xfe, enc.encode('After padding'))],
      { paddingBeforeFirst: 4 }
    );

    const segments = parseJpegSegments(jpeg);
    const com = segments.find((s) => s.type === 'COM (Comment)');
    expect(com).toBeDefined();
    expect(com?.isPrivacyMetadata).toBe(true);
    expect(com?.preview).toContain('After padding');
  });

  it('flags APP2..APP13 and APP15 as privacy metadata', () => {
    const payload = new Uint8Array([0x41, 0x42, 0x43]);
    const markers = [0xe2, 0xe3, 0xed, 0xef];
    const jpeg = buildSyntheticJpeg(markers.map((m) => makeJpegSegment(m, payload)));
    const segments = parseJpegSegments(jpeg).filter((s) => !s.type.startsWith('SOS'));

    expect(segments.length).toBe(markers.length);
    expect(segments.every((s) => s.isPrivacyMetadata)).toBe(true);
  });

  it('handles truncated and malformed JPEG buffers gracefully', () => {
    expect(parseJpegSegments(new Uint8Array(0))).toEqual([]);
    expect(parseJpegSegments(new Uint8Array([0xff, 0xd8, 0xff]))).toEqual([]);
    expect(parseJpegSegments(new Uint8Array([0xff, 0xd8, 0xff, 0xe1, 0x00]))).toEqual([]);
    // Length < 2 must stop immediately without looping forever
    expect(parseJpegSegments(new Uint8Array([0xff, 0xd8, 0xff, 0xe1, 0x00, 0x01]))).toEqual([]);
    // Truncated segment payload clamps safely
    const partial = new Uint8Array([0xff, 0xd8, 0xff, 0xfe, 0x00, 0x40, 0x41, 0x42]);
    const segs = parseJpegSegments(partial);
    expect(segs.length).toBe(1);
    expect(segs[0]?.type).toBe('COM (Comment)');
  });
});
