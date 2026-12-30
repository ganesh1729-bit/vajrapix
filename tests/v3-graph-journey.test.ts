import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { EvidenceGraph } from '../src/features/inspector/EvidenceGraph';
import { describe, expect, it } from 'vitest';
import { buildFileJourney } from '../src/core/inspector/fileJourney';
import { buildProvenanceGraph } from '../src/core/inspector/provenanceGraph';
import { buildOfflineMapPin, formatCoordinates, projectLatLngToMap } from '../src/core/inspector/worldMapData';
import { parseImageMetadata } from '../src/core/metadata/exifParser';
import { buildEvidence } from '../src/core/metadata/evidence';
import { scorePrivacyRisk } from '../src/core/metadata/riskScorer';
import type { InspectResult } from '../src/types/metadata';
import { buildLeakyPngWithText } from './fixtures/syntheticImages';

const encode = (value: string) => [...new TextEncoder().encode(value)];
const size = (n: number) => [n >>> 24, n >>> 16 & 255, n >>> 8 & 255, n & 255];
const box = (type: string, data: number[]) => [...size(data.length + 8), ...encode(type), ...data];
const segment = (marker: number, data: number[]) => [255, marker, ...size(data.length + 2).slice(2), ...data];
const jpeg = (...parts: number[][]) => new Uint8Array([255, 216, ...parts.flat(), 255, 217]);

async function inspect(bytes: Uint8Array<ArrayBuffer>, filename = 'image.jpg'): Promise<InspectResult> {
  const metadata = await parseImageMetadata(bytes);
  return {
    filename, metadata, risk: scorePrivacyRisk(metadata), sha256: '',
    evidence: buildEvidence(bytes.buffer, filename, metadata),
    stats: { width: 1600, height: 1200, megapixels: 1.92, aspectRatio: '4:3', hasAlpha: false,
      histogram: { r: [], g: [], b: [] } },
  };
}

it('counts PNG text visible in Inspector even without raw EXIF tags', async () => {
  const bytes = Uint8Array.from(buildLeakyPngWithText('Comment', 'John Doe'));
  const report = await inspect(bytes, 'comment.png');
  expect(report.metadata.entries.map(entry => entry.value)).toContain('Comment: John Doe');
  const graph = buildProvenanceGraph(bytes, report);
  expect(graph.nodes.find(node => node.kind === 'metadata')?.details).toEqual(['1 parsed field']);
});

// Big-endian TIFF with IFD0, ExifIFD and GPSIFD in a JPEG APP1 segment.
function camera() {
  const entry = (tag: number, type: number, count: number, value: number) =>
    [...size(tag).slice(2), 0, type, ...size(count), ...size(value)];
  const coordinate = (degrees: number, minutes: number) => [degrees, 1, minutes, 1, 0, 1].flatMap(size);
  return jpeg(segment(225, [
    ...encode('Exif\0\0MM'), 0, 42, ...size(8), 0, 4,
    ...entry(271, 2, 6, 134), ...entry(272, 2, 8, 140),
    ...entry(34665, 4, 1, 62), ...entry(34853, 4, 1, 80), ...size(0),
    0, 1, ...entry(36867, 2, 20, 148), ...size(0),
    0, 4, ...entry(1, 2, 2, 78 << 24), ...entry(2, 5, 3, 168),
    ...entry(3, 2, 2, 69 << 24), ...entry(4, 5, 3, 192), ...size(0),
    ...encode('Nikon\0D850 FX\0' + '2025:05:09 10:11:12\0'), ...coordinate(28, 30), ...coordinate(77, 15),
  ]));
}

const xml = '<xmpMM:History><rdf:Seq>' +
  '<rdf:li stEvt:action="saved" stEvt:softwareAgent="Lightroom" stEvt:when="2024-03-05"/>' +
  '<rdf:li><stEvt:action>exported</stEvt:action><stEvt:softwareAgent>Photoshop</stEvt:softwareAgent></rdf:li>' +
  '</rdf:Seq></xmpMM:History>';
const xmp = (value: string) => segment(225, encode('http://ns.adobe.com/xap/1.0/\0' + value));
function credential(type: string, payload: number[]) {
  return segment(235, [...encode('JP'), 0, 1, ...size(1), ...box('jumb', [
    ...box('jumd', [...encode(type), 0, 17, 0, 16, 128, 0, 0, 170, 0, 56, 155, 113,
      3, ...encode('c2pa.actions.v2\0')]), ...box(type, payload),
  ])]);
}

describe('Inspector provenance', () => {
  it.each(['GIF87a', 'GIF89a', 'BM'])('shows %s in the image and encoding nodes', async signature => {
    const bytes = signature === 'BM'
      ? Uint8Array.from(Buffer.from('424d3a000000000000003600000028000000010000000100000001001800' +
        '000000000400000000000000000000000000000000000000ffffff00', 'hex'))
      : Uint8Array.from(Buffer.from('R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==', 'base64'));
    bytes.set(encode(signature));
    const format = signature === 'BM' ? 'BMP' : 'GIF';
    const result = await inspect(bytes, 'untitled');
    expect(result.risk.findings.some(f => f.id === 'limited')).toBe(true);
    const graph = buildProvenanceGraph(bytes, result);
    for (const id of ['image', 'encoding']) expect(graph.nodes.find(n => n.id === id)?.details).toContain(format);
    expect(graph.journey.at(-1)?.medium).toBe(format);
  });

  it('keeps stripped GIF evidence factual and renders accessible circular controls', async () => {
    const bytes = Uint8Array.from(Buffer.from('R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==', 'base64'));
    const result = await inspect(bytes, 'stripped.gif');
    delete result.stats;
    const report = buildProvenanceGraph(bytes, result);
    expect(report.nodes.map(n => n.kind)).toEqual(['image', 'format', 'dimensions', 'encoding', 'metadata', 'leak']);
    expect(report.nodes.every(n => n.confidence === 'verified')).toBe(true);
    expect(report.nodes.map(n => n.sublabel)).toEqual([
      'stripped.gif', 'GIF89a', `1×1 · ${bytes.length} B`, 'LZW compression', 'No metadata fields detected', 'Limited inspection',
    ]);
    expect(report.edges).toHaveLength(5);
    expect(report.mapPin).toBeNull();
    const html = renderToStaticMarkup(createElement(EvidenceGraph, { report }));
    expect(html.match(/role="button"/g)).toHaveLength(6);
    expect(html).toContain('aria-pressed="true" aria-label="Image Hub"');
    expect(html.match(/<circle /g)?.length).toBeGreaterThanOrEqual(6);
    expect(html).not.toContain('<rect');
    expect(html).toMatch(/aria-live="polite"[^>]*><strong>Image Hub<\/strong>.*stripped\.gif/);
    expect(html).toContain('Reset view');
  });

  it('shows measured size without guessing missing JPEG quality', async () => {
    const bytes = jpeg();
    const result = await inspect(bytes);
    const report = buildProvenanceGraph(bytes, result);
    expect(report.nodes.find(n => n.kind === 'dimensions')?.details).toContain('1600×1200 · 4 B');
    expect(report.nodes.find(n => n.kind === 'leak')?.details).toContain('No privacy findings detected');
    expect(report.nodes.find(n => n.kind === 'encoding')?.details.join(' ')).not.toContain('Estimated quality');
    expect(report.edges.filter(e => e.target === 'encoding').map(e => e.style)).toEqual(['solid']);
  });

  it('rejects XMP lookalikes in GIF comments and unrelated JPEG APP1 segments', async () => {
    const gif = Buffer.from('R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==', 'base64');
    const msg = encode('<xmpMM:History><rdf:li stEvt:action="saved" stEvt:softwareAgent="Fake"/></xmpMM:History>');
    const comment = new Uint8Array([...gif.subarray(0, -1), 33, 254, msg.length, ...msg, 0, 59]);
    for (const bytes of [comment, jpeg(segment(225, msg)), jpeg(xmp(xml.replace('</rdf:Seq>', '')))]) {
      expect(buildFileJourney(bytes, await inspect(bytes)).map(h => h.stage)).toEqual(['current']);
    }
  });

  it('rejects an unterminated jumd label even with consistent box sizes', async () => {
    const bytes = jpeg(credential('json', encode('{"actions":[{"action":"c2pa.edited"}]}')));
    for (const index of [5, 17, 25]) bytes[index] = bytes[index]! - 1;
    expect(bytes[62]).toBe(0);
    const bad = bytes.filter((_, i) => i !== 62);
    expect(buildFileJourney(bad, await inspect(bad)).map(h => h.stage)).toEqual(['current']);
  });

  it('reads EXIF directly from the camera JPEG and links recorded facts', async () => {
    const bytes = camera();
    const result = await inspect(bytes);
    const graph = buildProvenanceGraph(bytes, result);
    expect(graph.journey[0]).toMatchObject({
      step: 1, stage: 'capture', actor: 'Nikon D850 FX', timestamp: '2025:05:09 10:11:12', confidence: 'verified',
    });
    expect(graph.mapPin).toMatchObject({ lat: 28.5, lng: 77.25, source: 'exif-gps', regionHint: 'Asia' });
    expect(projectLatLngToMap(graph.mapPin!.lat, graph.mapPin!.lng, 720, 360)).toEqual({ x: 514.5, y: 123 });
    expect(graph.edges.map(e => e.target)).toEqual(expect.arrayContaining(['device', 'location', 'timeline']));
    expect(graph.edges.every(e => e.style === 'solid')).toBe(true);
    expect(graph.journey.at(-1)?.evidence).toContain('1600 × 1200 px');
  });

  it('uses Skia markers and custom DQT without claiming a device', async () => {
    const bytes = jpeg(segment(254, encode('Google Skia')), segment(219, [0, ...Array(64).fill(7)]));
    const graph = buildProvenanceGraph(bytes, await inspect(bytes));
    expect(graph.journey[0]).toMatchObject({ stage: 'reencode', actor: 'Google / Skia', confidence: 'inferred' });
    expect(graph.journey[0]?.evidence).toContain('Custom JPEG quantization tables');
    expect(graph.nodes.some(n => n.kind === 'device')).toBe(false);
    expect(graph.edges).toContainEqual(expect.objectContaining({ target: 'platform', style: 'dashed' }));
  });

  it('requires more than image dimensions and never attributes a modification date to capture', async () => {
    const bytes = jpeg();
    const result = await inspect(bytes);
    result.metadata.rawTags.ModifyDate = result.metadata.dateTaken = '2025:03:03 09:30:00';
    expect(buildFileJourney(bytes, result).map(h => h.stage)).toEqual(['current']);
    result.filename = 'IMG-20250101-WA0023.jpg';
    expect(buildFileJourney(bytes, result)[0]).toMatchObject({ stage: 'share-inferred', actor: 'WhatsApp' });
  });

  it('extracts separate XMP and JUMBF actions without claiming signature validation', async () => {
    const bytes = jpeg(xmp(xml), credential('json', encode(JSON.stringify({ actions: [
      { action: 'c2pa.created', softwareAgent: { name: 'Pixel Camera' } },
      { action: 'c2pa.edited', digitalSourceType: 'trainedAlgorithmicMedia' },
    ] }))));
    const hops = buildFileJourney(bytes, await inspect(bytes));
    expect(hops.map(h => h.title)).toEqual([
      'saved', 'exported', 'C2PA assertion · c2pa.created', 'C2PA assertion · c2pa.edited', 'Current file',
    ]);
    expect(hops.map(h => h.actor).slice(0, 3)).toEqual(['Lightroom', 'Photoshop', 'Pixel Camera']);
    expect(hops[0]?.timestamp).toBe('2024-03-05');
    expect(hops[3]?.evidence).toContain('trainedAlgorithmicMedia');
    expect(hops[3]?.evidence).toContain('Signature not checked');
  });

  it('reads CBOR actions, tolerates every truncated prefix and ignores isolated markers', async () => {
    const bytes = jpeg(credential('cbor', [161, 103, ...encode('actions'), 129, 161, 102,
      ...encode('action'), 108, ...encode('c2pa.created')]));
    const result = await inspect(bytes);
    expect(buildFileJourney(bytes, result)[0]?.title).toContain('c2pa.created');
    for (let i = 0; i < bytes.length - 2; i++)
      expect(buildFileJourney(bytes.subarray(0, i), result)).toHaveLength(1);
    const corrupt = jpeg(xmp(xml.slice(0, -10)), credential('cbor', [255]), segment(235, encode('jumb c2pa.actions')));
    expect(buildFileJourney(corrupt, await inspect(corrupt))).toHaveLength(1);
  });

  it('keeps all twelve nodes spaced and inferred links separate', async () => {
    const bytes = camera();
    const result = await inspect(bytes);
    result.metadata.rawTags.LensModel = '50 mm';
    result.metadata.software = 'Photoshop';
    result.evidence.timezone = 'UTC+05:30';
    const graph = buildProvenanceGraph(bytes, result, {
      verdict: 'inconclusive', aiProbability: 0.5, classifierScores: [], deterministicSignals: [],
      caveats: [], modelId: 'test', backend: 'wasm', durationMs: 2,
    });
    expect(graph.nodes).toHaveLength(12);
    for (const a of graph.nodes) for (const b of graph.nodes) {
      if (a !== b) expect(Math.abs(a.x - b.x) >= 150 || Math.abs(a.y - b.y) >= 90).toBe(true);
    }
    expect(graph.edges.filter(e => e.style === 'dashed').map(e => e.target)).toEqual(['timeline', 'platform', 'ai']);
  });
});

describe('offline map', () => {
  it('projects, clamps, formats and rejects non-finite inputs', () => {
    expect(projectLatLngToMap(0, 0)).toEqual({ x: 180, y: 90 });
    expect(projectLatLngToMap(90, -180)).toEqual({ x: 0, y: 0 });
    expect(projectLatLngToMap(-90, 180)).toEqual({ x: 360, y: 180 });
    expect(projectLatLngToMap(100, 200)).toEqual({ x: 360, y: 0 });
    expect(formatCoordinates(-12.5, -77)).toBe('12°30′0.00″S 77°0′0.00″W (-12.500000, -77.000000)');
    expect(() => projectLatLngToMap(NaN, 0)).toThrow(RangeError);
    expect(() => projectLatLngToMap(0, Infinity)).toThrow(RangeError);
    expect(() => projectLatLngToMap(0, 0, Infinity)).toThrow(RangeError);
  });

  it('rejects invalid pins and plain PNG text GPS', async () => {
    const { metadata } = await inspect(camera());
    metadata.format = 'png';
    metadata.rawTags = { latitude: 28.5, longitude: 77.25 };
    expect(buildOfflineMapPin(metadata)).toBeNull();
    metadata.format = 'jpeg';
    metadata.gps!.latitude = 91;
    expect(buildOfflineMapPin(metadata)).toBeNull();
  });
});
