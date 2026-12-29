import { encode } from 'fast-png';
import { unzlibSync } from 'fflate';
import type { RawPixelBuffer } from '../../types/image';
import { crc32 } from '../binary/pngChunks';

export function encodeExactPng(pixels: RawPixelBuffer): ArrayBuffer {
  const bytes = encode({ ...pixels, channels: 4, depth: 8 }, { zlib: { level: 1 } });
  return bytes.slice().buffer;
}

// fast-png writes one IDAT, RGBA8 scanlines with filter 0 and no color profile.
// Decode only this subset directly. Leave all other formats to the browser.
export function decodeExactPng(buffer: ArrayBuffer): RawPixelBuffer | null {
  if (buffer.byteLength < 63) return null;
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);
  const validChunk = (start: number, length: number, type: string) =>
    view.getUint32(start) === length &&
    type === String.fromCharCode(...bytes.subarray(start + 4, start + 8)) &&
    crc32(bytes.subarray(start + 4, start + 8 + length)) === view.getUint32(start + 8 + length);

  if (view.getUint32(0) !== 0x89504e47 || view.getUint32(4) !== 0x0d0a1a0a ||
      !validChunk(8, 13, 'IHDR') || view.getUint32(24) !== 0x08060000 || bytes[28] !== 0) {
    return null;
  }

  const width = view.getUint32(16);
  const height = view.getUint32(20);
  const idatLength = view.getUint32(33);
  if (!width || !height || width * height > 64_000_000 ||
      idatLength + 57 !== bytes.length || !validChunk(33, idatLength, 'IDAT') ||
      !validChunk(45 + idatLength, 0, 'IEND')) return null;

  const stride = width * 4;
  const size = (stride + 1) * height;
  try {
    // Bound decompression before processing untrusted image data.
    const rows = unzlibSync(bytes.subarray(41, 41 + idatLength), { out: new Uint8Array(size + 1) });
    if (rows.length !== size) return null;
    for (let y = 0; y < height; y++) {
      const offset = (stride + 1) * y;
      if (rows[offset] !== 0) return null;
      rows.copyWithin(stride * y, offset + 1, offset + 1 + stride);
    }
    return { width, height, data: new Uint8ClampedArray(rows.buffer, rows.byteOffset, stride * height) };
  } catch {
    return null;
  }
}
