import exifr from 'exifr';
import { unzlibSync } from 'fflate';
import type { BinaryChunkInfo, ImageContainerFormat } from '../../types/metadata';
import { extractEmbeddedThumbnail } from './thumbnailExtractor';

const options = {
  tiff: true, ifd0: {}, exif: true, gps: true, interop: true, ifd1: true,
  makerNote: true, userComment: true, jfif: true, ihdr: false, iptc: true,
  xmp: { multiSegment: true }, icc: { multiSegment: true },
  // Keep EXIF wall-clock values timezone-free. Reviving them as Date would invent UTC.
  reviveValues: false, mergeOutput: false,
};

function bytesLabel(bytes: Uint8Array, key: string) {
  const text = new TextDecoder().decode(bytes.subarray(0, 8));
  if (/usercomment/i.test(key)) {
    const body = bytes.subarray(/^(ASCII|UNICODE|JIS|\0{8})/.test(text) ? 8 : 0);
    const encoding = text.startsWith('UNICODE') ? (body[0] === 254 || body[0] === 0 ? 'utf-16be' : 'utf-16le')
      : text.startsWith('JIS') ? 'shift_jis' : 'utf8';
    return new TextDecoder(encoding).decode(body).replace(/\0+$/, '');
  }
  return bytes.length + ' bytes · ' + Array.from(bytes.subarray(0, 32), n => n.toString(16).padStart(2, '0')).join(' ');
}

export function normalizeTag(key: string, value: unknown): unknown {
  if (!value || typeof value !== 'object') return value;
  if (value instanceof Uint8Array) return bytesLabel(value, key);
  // Drop custom prototypes, keep nested XMP lists and avoid cloning whole file-backed views.
  try {
    return JSON.parse(JSON.stringify(value, (k, item: unknown) =>
      item instanceof Uint8Array ? bytesLabel(item, k) :
      item instanceof DataView ? Array.from(new Uint8Array(item.buffer, item.byteOffset, Math.min(128, item.byteLength))) :
      ArrayBuffer.isView(item) ? Array.prototype.slice.call(item, 0, 128) :
      typeof item === 'bigint' ? item.toString() : item));
  } catch {
    return '[Unreadable structure]';
  }
}

export async function readTags(bytes: Uint8Array, format: ImageContainerFormat, chunks: BinaryChunkInfo[]) {
  const groups: Record<string, unknown> = Object.create(null);
  const rawTags: Record<string, unknown> = Object.create(null);
  let tiff: Uint8Array | undefined;
  if (format === 'jpeg' || format === 'unknown') {
    const result: unknown = await exifr.parse(bytes, options).catch(() => undefined);
    if (result && typeof result === 'object') Object.assign(groups, result);
  }

  // Parse RIFF sidecars independently. The full exifr build has no WebP file parser.
  for (const { type, offset, length, preview } of chunks) {
    if (format !== 'webp' && format !== 'png') break;
    if (offset + 8 + length > bytes.length) continue;
    const data = bytes.subarray(offset + 8, offset + 8 + length);
    try {
      if (type === 'EXIF' || type === 'eXIf') {
        tiff = data.slice(new TextDecoder().decode(data.subarray(0, 6)) === 'Exif\0\0' ? 6 : 0);
        Object.assign(groups, await exifr.parse(tiff, options));
      } else if (type === 'ICCP' || type === 'iCCP') {
        const icc = type === 'ICCP' ? data.slice() : unzlibSync(data.subarray(data.indexOf(0) + 2), { out: new Uint8Array(2 ** 21) });
        groups.icc = await exifr.sidecar(icc, options, 'icc');
      } else if (type === 'XMP ' || (type === 'iTXt' && preview?.startsWith('XML:com.adobe.xmp: '))) {
        const xml = type === 'XMP ' ? data.slice() : new TextEncoder().encode(preview!.slice('XML:com.adobe.xmp: '.length));
        groups.xmp = await exifr.sidecar(xml, options, 'xmp');
      }
    } catch {
      // Invalid sidecars remain visible in the binary explorer.
    }
  }
  for (const [group, fields] of Object.entries(groups)) {
    if (group === 'makerNote' || group === 'userComment') {
      rawTags[group === 'makerNote' ? 'MakerNote' : 'UserComment'] = normalizeTag(group, fields);
      continue;
    }
    if (!fields || typeof fields !== 'object') continue;
    for (const [key, value] of Object.entries(fields)) {
      const distinct = group === 'ifd1' || group === 'jfif' || group === 'icc' || key in rawTags;
      rawTags[distinct ? group + '.' + key : key] = normalizeTag(key, value);
    }
  }
  const extracted = Object.entries(rawTags);
  // Standard PNG keywords remain searchable and feed the same verdict as EXIF.
  for (const { type, preview } of chunks) {
    if (!preview || !['tEXt', 'zTXt', 'iTXt'].includes(type)) continue;
    const divider = preview.indexOf(': ');
    if (divider < 1) continue;
    const key = preview.slice(0, divider);
    const value = preview.slice(divider + 2);
    if (key === 'Author') rawTags.Artist ??= value;
    if (key === 'Software') rawTags.Software ??= value;
    if (key === 'Camera') rawTags.Model ??= value;
    if (key === 'GPS') {
      const match = value.match(/^([0-9.]+)\s*([NS]),\s*([0-9.]+)\s*([EW])\b/i);
      if (match) {
        rawTags.latitude ??= Number(match[1]) * (match[2]!.toUpperCase() === 'S' ? -1 : 1);
        rawTags.longitude ??= Number(match[3]) * (match[4]!.toUpperCase() === 'W' ? -1 : 1);
      }
    }
  }
  const thumbnail = tiff || format === 'jpeg' || format === 'unknown'
    ? await extractEmbeddedThumbnail(tiff ?? bytes) : undefined;
  return { rawTags, thumbnail, extracted };
}
