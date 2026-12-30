import { plainEnglishSummary } from '../src/core/inspector/plainEnglishSummary';
import { analyzeOpticalMetadata } from '../src/core/forensics/opticalAnalysis';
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
  it('F8 distinguishes ordinary comments from depth and HDR metadata', async () => {
    const bytes = png(makePngChunk('tEXt', text('Comment\0No GDepth:Data or GainMap here')),
      makePngChunk('tEXt', text('Comment\0GDepth:Data="abc" hdrgm:Version AppleDepth')),
      makePngChunk('IDAT', zlibSync(new Uint8Array(5))));
    const meta = await parseImageMetadata(bytes);
    const evidence = buildEvidence(bytes.slice().buffer, '', meta);
    expect(analyzeOpticalMetadata(meta, bytes).hasEmbeddedDepthMap).toBe(false);
    expect(evidence.auxiliary).toEqual([]);
    expect(plainEnglishSummary(meta, evidence, scorePrivacyRisk(meta)).paragraphs.join(' ')).not.toMatch(/gain map/i);
    const xmp = png(makePngChunk('iTXt', text('XML:com.adobe.xmp\0\0\0\0\0<x GDepth:Data="abc" hdrgm:Version="1"/>')));
    const tagged = await parseImageMetadata(xmp);
    expect(analyzeOpticalMetadata(tagged, xmp).depthMapSource).toBe('gdepth-xmp');
    expect(buildEvidence(xmp.slice().buffer, '', tagged).auxiliary).toHaveLength(1);
  });

  it.each([0, 16])('F9 rejects zero quantizers at DQT precision byte %i', async info => {
    const values = new Uint8Array(info ? 128 : 64).fill(1);
    values.fill(0, values.length - (info ? 2 : 1));
    const bytes = join(buildSyntheticJpeg([makeJpegSegment(0xdb, join(Uint8Array.of(info), values))]));
    const meta = await parseImageMetadata(bytes);
    const evidence = buildEvidence(bytes.buffer, '', meta);
    expect(evidence.jpeg?.tables).toEqual([]);
    expect(evidence.jpeg?.quality).toBeUndefined();
    expect(plainEnglishSummary(meta, evidence, scorePrivacyRisk(meta)).paragraphs.join(' ')).not.toContain('%');
  });

  it('F7 omits printable Latin-1 JPEG bytes from every summary field', async () => {
    const bytes = png(makePngChunk('tEXt', Buffer.from('Camera\0\xff\xd8\xff\xe0JFIF', 'latin1')),
      makePngChunk('IDAT', zlibSync(new Uint8Array(5))));
    const meta = await parseImageMetadata(bytes);
    expect(meta.device).toContain('JFIF');
    const summary = plainEnglishSummary(meta, buildEvidence(bytes.slice().buffer, '', meta), scorePrivacyRisk(meta));
    expect([summary.verdict, ...summary.paragraphs].join(' ')).not.toMatch(/ÿ|JFIF|device identity/);
  });

  it('reports prior Google processing alongside surviving tags, compression and filename evidence', async () => {
    const bytes = join(buildSyntheticJpeg([
      makeJpegSegment(0xdb, new Uint8Array([0, ...Array(64).fill(20)])),
      makeJpegSegment(0xc0, new Uint8Array([8,0,10,0,20,3,1,34,0,2,17,1,3,17,1])),
    ]));
    const meta = { ...await parseImageMetadata(bytes), software: 'Google', dateTaken: '2026-07-24 10:33:20' };
    const evidence = buildEvidence(bytes.buffer, 'IMG_20260724_103320_HDR.jpg', meta);
    const summary = plainEnglishSummary(meta, evidence, scorePrivacyRisk(meta));
    expect(summary.verdict).toMatch(/Google.*re-encoding.*partial metadata removal/);
    const text = summary.paragraphs.join(' ');
    expect(text).toContain('24 July 2026 at 10:33:20');
    expect(text).toContain('HDR');
    expect(text).toMatch(/baseline JPEG.*custom compression tables.*% standard quality.*4:2:0/i);
    expect(text).not.toMatch(/DQT|SOF0|RMSE|SHA-256|·/);
    expect(summary.paragraphs.at(-1)).toMatch(/timestamp.*software tag.*filename/i);
    expect(text).toContain('no data appended');
  });

  it('only includes readable fields, even with raw binary previews and GPS arrays', () => {
    const garbage = 'Exif MM*\uFFFD';
    const meta = createMockMetadata({
      device: 'Motorola Edge', software: 'junk\u0007data', dateTaken: '2026:07:24 10:33:20',
      gps: { latitude: 19.1234, longitude: 72.4567, googleMapsUrl: '' },
      rawTags: { GPSTimeStamp: [5, 35, 46], FocalLength: 5.56, FocalLengthIn35mmFormat: 24 },
      entries: [['Binary:APP1 (EXIF/XMP)@2', garbage], ['GPSTimeStamp', '[5, 35, 46]'],
        ['LensModel', garbage], ['FocalLengthIn35mmFormat', '24']].map(([key, value]) => ({
          key: key!, label: key!, value: value!, category: 'camera', isSensitive: false,
        })),
    });
    const evidence = buildEvidence(new ArrayBuffer(0), '', meta);
    evidence.jpeg = { tables: [], frame: 'SOF0', standard: true, quality: 95, rmse: 0 };
    evidence.timezone = 'Estimated UTC+05:30';
    const summary = plainEnglishSummary(meta, evidence, scorePrivacyRisk(meta));
    const prose = summary.paragraphs.join(' ');
    expect(summary.paragraphs).toHaveLength(3);
    expect(prose).toMatch(/Motorola Edge.*UTC\+05:30.*GPS.*19.1234.*5.56 mm.*24 mm full-frame equivalent.*95%/);
    expect(prose).not.toMatch(/Binary:|Exif MM|\uFFFD|\p{Cc}|junk|\[5, 35, 46\]|GPSTimeStamp|FocalLength|·|SOF0|RMSE/u);
    expect(summary.paragraphs[2]).toMatch(/Sanitizer will strip.*GPS.*lens tags/);
  });

  it('reports concrete location and device traces without inventing sanitization', () => {
    const meta = createMockMetadata({ device: 'Example Camera', totalTagCount: 2,
      gps: { latitude: 10, longitude: 20, googleMapsUrl: '' } });
    const result = plainEnglishSummary(meta, buildEvidence(new ArrayBuffer(0), '', meta), scorePrivacyRisk(meta));
    expect(result.paragraphs[0]).toMatch(/Example Camera.*GPS coordinates are 10, 20/);
    expect(result.verdict).not.toContain('stripping');
    expect(result.paragraphs[2]).toContain('Sanitizer');
  });

  it('matches both IJG tables at Q85 and retains an equivalent for a custom table', async () => {
    const y = [
      5,3,4,4,4,3,5,4,4,4,5,5,5,6,7,12,
      8,7,7,7,7,15,11,11,9,12,17,15,18,18,17,15,
      17,17,19,22,28,23,19,20,26,21,17,17,24,33,24,26,
      29,29,31,31,31,19,23,34,36,34,30,36,28,30,31,30,
    ];
    const c = [5,5,5,7,6,7,14,8,8,14,30,20,17,20, ...Array(50).fill(30)];
    for (const standard of [true, false]) {
      if (!standard) c[0] = 20;
      const bytes = join(buildSyntheticJpeg([makeJpegSegment(0xdb, new Uint8Array([0,...y,1,...c]))]));
      const meta = await parseImageMetadata(bytes);
      expect(buildEvidence(bytes.buffer, '', meta).jpeg).toMatchObject({ quality: 85, standard });
    }
  });

  it('identifies ICC, HDR, MPF and XMP signals separately', async () => {
    const bytes = join(buildSyntheticJpeg([
      makeJpegSegment(0xe2, text('ICC_PROFILE\0Display P3')),
      makeJpegSegment(0xe2, text('MPF\0MM')),
      makeJpegSegment(0xe1, text('hdrgm:Version Adobe Lightroom')),
    ]));
    const report = buildEvidence(bytes.buffer, '', await parseImageMetadata(bytes));
    expect(report.colorProfile).toBe('Display P3');
    expect(report.auxiliary).toHaveLength(2);
    expect(report.aiMarkers).toContain('Adobe / XMP editing trace');
  });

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
