import exifr from 'exifr';
import type {
  BinaryChunkInfo,
  GpsCoordinates,
  ImageContainerFormat,
  MetadataCategory,
  MetadataEntry,
  ParsedMetadata,
} from '../../types/metadata';
import { isPng, parsePngChunks } from '../binary/pngChunks';
import { isJpeg, parseJpegSegments } from '../binary/jpegSegments';
import { extractEmbeddedThumbnail } from './thumbnailExtractor';

/**
 * Structural tags emitted by normal image encoders (not personal leaks).
 * Excluded from privacy tag counts so freshly sanitized images verify at 0 tags.
 */
const STRUCTURAL_IGNORED_KEYS = new Set([
  'ImageWidth',
  'ImageHeight',
  'ExifImageWidth',
  'ExifImageHeight',
  'BitDepth',
  'ColorType',
  'Compression',
  'Filter',
  'Interlace',
  'JFIFVersion',
  'ResolutionUnit',
  'XResolution',
  'YResolution',
  'ThumbnailWidth',
  'ThumbnailHeight',
  'ColorSpace',
  'Orientation',
  'SamplesPerPixel',
  'BitsPerSample',
  'PhotometricInterpretation',
  'YCbCrPositioning',
  'ComponentsConfiguration',
]);

const SENSITIVE_KEYS = new Set([
  'latitude',
  'longitude',
  'GPSLatitude',
  'GPSLongitude',
  'GPSAltitude',
  'GPSDateStamp',
  'GPSTimeStamp',
  'Make',
  'Model',
  'LensMake',
  'LensModel',
  'SerialNumber',
  'BodySerialNumber',
  'InternalSerialNumber',
  'LensSerialNumber',
  'CameraOwnerName',
  'OwnerName',
  'Artist',
  'Creator',
  'Copyright',
  'HostComputer',
  'DateTimeOriginal',
  'CreateDate',
  'ModifyDate',
  'Software',
  'CreatorTool',
  'UserComment',
  'ImageDescription',
  'XPAuthor',
  'XPComment',
]);

function detectFormat(bytes: Uint8Array): ImageContainerFormat {
  if (isPng(bytes)) return 'png';
  if (isJpeg(bytes)) return 'jpeg';
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 && // R
    bytes[1] === 0x49 && // I
    bytes[2] === 0x46 && // F
    bytes[3] === 0x46 && // F
    bytes[8] === 0x57 && // W
    bytes[9] === 0x45 && // E
    bytes[10] === 0x42 && // B
    bytes[11] === 0x50 // P
  ) {
    return 'webp';
  }
  return 'unknown';
}

function categorizeKey(key: string): MetadataCategory {
  const k = key.toLowerCase();
  if (k.includes('gps') || k === 'latitude' || k === 'longitude') {
    return 'location';
  }
  if (
    k.includes('date') ||
    k.includes('time') ||
    k.includes('offset')
  ) {
    return 'datetime';
  }
  if (
    k === 'make' ||
    k === 'model' ||
    k.includes('serial') ||
    k.includes('owner') ||
    k.includes('hostcomputer')
  ) {
    return 'device';
  }
  if (
    k.includes('software') ||
    k.includes('creator') ||
    k.includes('artist') ||
    k.includes('author') ||
    k.includes('copyright') ||
    k.includes('profile')
  ) {
    return 'software';
  }
  if (
    k.includes('exposure') ||
    k.includes('iso') ||
    k.includes('focal') ||
    k.includes('aperture') ||
    k.includes('fnumber') ||
    k.includes('shutter') ||
    k.includes('flash') ||
    k.includes('lens') ||
    k.includes('metering') ||
    k.includes('whitebalance')
  ) {
    return 'camera';
  }
  return 'other';
}

function humanizeKey(key: string): string {
  return key
    .replace(/^GPS/, 'GPS ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/_/g, ' ')
    .trim();
}

function formatTagValue(val: unknown): string {
  if (val === null || val === undefined) return '';
  if (val instanceof Date) {
    return Number.isNaN(val.getTime()) ? '' : val.toISOString();
  }
  if (val instanceof Uint8Array) {
    return `<Binary ${val.byteLength} bytes>`;
  }
  if (Array.isArray(val)) {
    return val
      .slice(0, 8)
      .map((v) => String(v))
      .join(', ')
      .concat(val.length > 8 ? ` (+${val.length - 8} more)` : '');
  }
  if (typeof val === 'object') {
    try {
      const json = JSON.stringify(val);
      return json.length > 160 ? `${json.slice(0, 160)}…` : json;
    } catch {
      return '[Object]';
    }
  }
  return String(val).trim();
}

function buildDeviceString(raw: Record<string, unknown>): string | undefined {
  const make = typeof raw.Make === 'string' ? raw.Make.trim() : '';
  const model = typeof raw.Model === 'string' ? raw.Model.trim() : '';
  if (!make && !model) return undefined;
  if (!make) return model;
  if (!model) return make;
  if (model.toLowerCase().startsWith(make.toLowerCase())) return model;
  return `${make} ${model}`;
}

function extractGps(raw: Record<string, unknown>): GpsCoordinates | undefined {
  const lat = raw.latitude;
  const lng = raw.longitude;
  if (
    typeof lat !== 'number' ||
    typeof lng !== 'number' ||
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    Math.abs(lat) > 90 ||
    Math.abs(lng) > 180
  ) {
    return undefined;
  }
  const alt =
    typeof raw.GPSAltitude === 'number' && Number.isFinite(raw.GPSAltitude)
      ? raw.GPSAltitude
      : undefined;

  const roundedLat = Number(lat.toFixed(6)) || 0;
  const roundedLng = Number(lng.toFixed(6)) || 0;

  return {
    latitude: roundedLat,
    longitude: roundedLng,
    altitude: alt !== undefined ? Number(alt.toFixed(2)) || 0 : undefined,
    googleMapsUrl: `https://www.google.com/maps?q=${roundedLat.toFixed(6)},${roundedLng.toFixed(6)}`,
  };
}

/**
 * Performs comprehensive metadata extraction across EXIF, XMP, IPTC, ICC,
 * low-level binary chunks/segments, GPS coordinates, and leaked thumbnails.
 */
export async function parseImageMetadata(
  input: ArrayBuffer | Uint8Array
): Promise<ParsedMetadata> {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  const format = detectFormat(bytes);

  let binaryChunks: BinaryChunkInfo[] = [];
  if (format === 'png') {
    binaryChunks = parsePngChunks(bytes);
  } else if (format === 'jpeg') {
    binaryChunks = parseJpegSegments(bytes);
  }

  let rawTags: Record<string, unknown> = {};
  try {
    const parsed = await exifr.parse(bytes, {
      tiff: true,
      xmp: true,
      icc: true,
      iptc: true,
      jfif: false,
      ihdr: false,
      gps: true,
      translateValues: true,
      mergeOutput: true,
    });
    if (parsed && typeof parsed === 'object') {
      rawTags = parsed as Record<string, unknown>;
    }
  } catch {
    // Graceful fallback: binary chunk data still works even on malformed EXIF
    rawTags = {};
  }

  const thumbnail = await extractEmbeddedThumbnail(bytes);
  const gps = extractGps(rawTags);
  const device = buildDeviceString(rawTags);

  const softwareCandidate =
    rawTags.Software ?? rawTags.CreatorTool ?? rawTags.ProcessingSoftware;
  const software =
    typeof softwareCandidate === 'string' && softwareCandidate.trim()
      ? softwareCandidate.trim()
      : undefined;

  const dateCandidate =
    rawTags.DateTimeOriginal ?? rawTags.CreateDate ?? rawTags.ModifyDate;
  const dateTaken = dateCandidate ? formatTagValue(dateCandidate) || undefined : undefined;

  const entries: MetadataEntry[] = [];
  for (const [key, value] of Object.entries(rawTags)) {
    if (STRUCTURAL_IGNORED_KEYS.has(key)) continue;
    const formatted = formatTagValue(value);
    if (!formatted) continue;

    entries.push({
      key,
      label: humanizeKey(key),
      value: formatted,
      category: categorizeKey(key),
      isSensitive: SENSITIVE_KEYS.has(key),
    });
  }

  // Surface raw PNG text chunks / JPEG COM segments that exifr may not expose
  for (const chunk of binaryChunks) {
    if (!chunk.isPrivacyMetadata || !chunk.preview) continue;
    const alreadyCovered =
      chunk.type.startsWith('APP1') || chunk.type === 'eXIf';
    if (alreadyCovered) continue;

    entries.push({
      key: `Binary:${chunk.type}@${chunk.offset}`,
      label: `Raw ${chunk.type}`,
      value: chunk.preview,
      category: 'other',
      isSensitive: true,
    });
  }

  // Sort sensitive entries to the top for immediate user visibility
  entries.sort((a, b) => Number(b.isSensitive) - Number(a.isSensitive));

  return {
    format,
    fileSizeBytes: bytes.byteLength,
    device,
    software,
    dateTaken,
    gps,
    thumbnail,
    entries,
    rawTags,
    binaryChunks,
    totalTagCount: entries.length,
  };
}
