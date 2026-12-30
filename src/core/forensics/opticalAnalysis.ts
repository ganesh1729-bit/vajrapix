import type { ParsedMetadata } from '../../types/metadata';
import type { OpticalMetadataReport } from '../../types/v2';

function reading(raw: unknown): number | null {
  let value: number;
  if (typeof raw === 'number') value = raw;
  else if (typeof raw === 'string' && raw.length <= 96) {
    const match = /^(?:f\/?)?(\d+(?:\.\d+)?)(?:\s*\/\s*(\d+(?:\.\d+)?))?\s*(?:mm|x|s|sec)?$/i.exec(raw.trim());
    if (!match) return null;
    value = Number(match[1]) / Number(match[2] ?? 1);
  } else if (Array.isArray(raw) && raw.length === 2 &&
      typeof raw[0] === 'number' && typeof raw[1] === 'number' && raw[1] > 0) {
    value = raw[0] / raw[1];
  } else if (raw && typeof raw === 'object' && 'numerator' in raw && 'denominator' in raw) {
    return reading([raw.numerator, raw.denominator]);
  } else return null;
  return Number.isFinite(value) && value > 0 ? value : null;
}

function tagKey(key: string) {
  return key.slice(Math.max(key.lastIndexOf('.'), key.lastIndexOf(':')) + 1)
    .toLowerCase().replace(/[\s_-]/g, '');
}

// Scan bounded windows even for large HEIC files. A generic MPF directory can
// also contain thumbnails or gain maps, so require depth-specific evidence.
function depthSource(bytes: Uint8Array, chunks: ParsedMetadata['binaryChunks']): OpticalMetadataReport['depthMapSource'] {
  if (!chunks.length) return scanDepth(bytes);
  let apple = false;
  for (const { type, offset, length, preview, isValidCrc } of chunks) {
    if (isValidCrc === false) continue;
    let data: Uint8Array;
    if (type === 'iTXt' && preview?.startsWith('XML:com.adobe.xmp: ')) {
      data = new TextEncoder().encode(preview);
    } else if (type === 'XMP ') {
      data = bytes.subarray(offset + 8, offset + 8 + length);
    } else if ((/^APP1\b/.test(type) && /^(http:\/\/ns\.adobe\.com\/x|<)/i.test(preview ?? '')) ||
               (/^APP2\b/.test(type) && preview?.startsWith('MPF'))) {
      data = bytes.subarray(offset + 4, offset + 4 + length);
    } else continue;
    const source = scanDepth(data);
    if (source === 'gdepth-xmp') return source;
    if (source === 'apple-portrait-mpf') apple = true;
  }
  return apple ? 'apple-portrait-mpf' : 'none';
}

function scanDepth(bytes: Uint8Array): OpticalMetadataReport['depthMapSource'] {
  const decoder = new TextDecoder('latin1');
  const stride = 64 * 1024;
  let apple = false;
  for (let start = 0; start < bytes.length; start += stride) {
    const chunk = decoder.decode(bytes.subarray(start, start + stride + 64)).toLowerCase();
    if (/\bgdepth:data\s*=\s*["'][^"'\s]|<gdepth:data\s*>\s*[^<\s]/.test(chunk)) {
      return 'gdepth-xmp';
    }
    if (chunk.includes('urn:com:apple:photo:aux:depth') ||
        chunk.includes('urn:com:apple:photo:aux:disparity') ||
        chunk.includes('urn:mpeg:hevc:2015:auxid:2') ||
        chunk.includes('appledepth') || chunk.includes('mpf:depthmap') ||
        chunk.includes('apple:portraitdepth')) apple = true;
  }
  return apple ? 'apple-portrait-mpf' : 'none';
}

export function analyzeOpticalMetadata(
  metadata: ParsedMetadata,
  buffer: ArrayBuffer | Uint8Array,
): OpticalMetadataReport {
  const tags = new Map<string, unknown>();
  for (const [key, value] of Object.entries(metadata.rawTags)) {
    const name = tagKey(key);
    if (!tags.has(name) || !/[.:]/.test(key)) tags.set(name, value);
  }
  for (const entry of metadata.entries) {
    const key = tagKey(entry.key);
    if (!tags.has(key)) tags.set(key, entry.value);
  }
  function numeric(...keys: string[]) {
    for (const key of keys) {
      const number = reading(tags.get(key));
      if (number !== null) return number;
    }
    return null;
  }

  const focalLengthMm = numeric('focallength', 'focallengthmm');
  const focalLength35mm = numeric('focallengthin35mmformat', 'focallengthin35mmfilm',
    'focallength35mm', 'focallength35mmequivalent');
  const digitalZoomRatio = numeric('digitalzoomratio');
  const lens = tags.get('lensmodel') ?? tags.get('lens');
  const lensModel = typeof lens === 'string' ? lens.replace(/\0/g, '').trim() || null : null;
  const apex = numeric('aperturevalue');
  const aperture = numeric('fnumber', 'aperture') ?? (apex === null ? null : reading(2 ** (apex / 2)));
  const exposureTime = numeric('exposuretime');
  const iso = numeric('iso', 'isospeedratings', 'photographicsensitivity', 'isospeed');
  const estimatedCropFactor = focalLengthMm && focalLength35mm
    ? reading(focalLength35mm / focalLengthMm) : null;
  const depthMapSource = depthSource(buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer), metadata.binaryChunks);
  const notes: string[] = [];
  if (digitalZoomRatio && digitalZoomRatio > 1) {
    notes.push('~' + digitalZoomRatio.toFixed(1) + 'x digital zoom applied');
  }
  if (estimatedCropFactor) notes.push('Estimated crop factor: ' + estimatedCropFactor.toFixed(2) + 'x');
  if (depthMapSource === 'gdepth-xmp') notes.push('Embedded Android GDepth map detected by XMP marker.');
  if (depthMapSource === 'apple-portrait-mpf') notes.push('Auxiliary depth or disparity marker detected.');
  if (!focalLength35mm) notes.push('Missing 35 mm equivalent focal length for distance estimation.');
  return {
    focalLengthMm, focalLength35mm, digitalZoomRatio, lensModel, aperture, exposureTime, iso,
    estimatedCropFactor, hasEmbeddedDepthMap: depthMapSource !== 'none', depthMapSource, notes,
  };
}
