import { parseJpegSegments } from '../binary/jpegSegments';
import { parsePngChunks } from '../binary/pngChunks';
import { parseWebpChunks } from '../binary/webpChunks';
import type { ExportFormat } from '../../types/image';

// Only for fresh default-sRGB canvas output. Some browsers attach their own
// display profile. Never run this on an input image with an unknown color space.
export function omitGeneratedProfiles(buffer: ArrayBuffer, format: ExportFormat): ArrayBuffer {
  const bytes = new Uint8Array(buffer);
  const cuts: { start: number; end: number }[] = [];
  if (format === 'image/jpeg') {
    for (const { type, offset } of parseJpegSegments(bytes)) {
      if (!type.startsWith('APP2')) continue;
      const length = new DataView(buffer).getUint16(offset + 2);
      const signature = new TextDecoder().decode(bytes.subarray(offset + 4, offset + 16));
      if (signature === 'ICC_PROFILE\0') cuts.push({ start: offset, end: offset + 2 + length });
    }
  } else if (format === 'image/webp') {
    for (const { type, offset, length } of parseWebpChunks(bytes)) {
      if (type === 'ICCP') cuts.push({ start: offset, end: offset + 8 + length + (length % 2) });
    }
  } else {
    for (const { type, offset, length } of parsePngChunks(bytes)) {
      if (type === 'iCCP') cuts.push({ start: offset, end: offset + 12 + length });
    }
  }
  if (!cuts.length) return buffer;
  const output = new Uint8Array(bytes.length - cuts.reduce((sum, c) => sum + c.end - c.start, 0));
  let from = 0;
  let to = 0;
  for (const { start, end } of cuts) {
    output.set(bytes.subarray(from, start), to);
    to += start - from;
    from = end;
  }
  output.set(bytes.subarray(from), to);
  if (format === 'image/webp') {
    const view = new DataView(output.buffer);
    view.setUint32(4, output.byteLength - 8, true);
    if (view.getUint32(12) === 0x56503858) output[20] = output[20]! & ~0x20; // VP8X ICC flag
  }
  return output.buffer;
}
