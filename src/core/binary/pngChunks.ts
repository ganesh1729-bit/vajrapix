import type { BinaryChunkInfo } from '../../types/metadata';

const PNG_SIGNATURE = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);

/**
 * PNG chunks that can leak text, timestamps, software history, EXIF, or profiles.
 * Structural/color-space chunks emitted by clean Canvas exports (IHDR, IDAT, IEND, sRGB, pHYs, gAMA)
 * are intentionally NOT flagged as privacy leaks.
 */
const PRIVACY_PNG_CHUNKS = new Set([
  'tEXt',
  'zTXt',
  'iTXt',
  'eXIf',
  'tIME',
  'iCCP',
]);

// Precomputed IEEE 802.3 CRC32 lookup table
const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

/** Computes standard unsigned 32-bit CRC32 checksum. */
export function crc32(data: Uint8Array, start = 0, end = data.length): number {
  let crc = 0xffffffff;
  for (let i = start; i < end; i++) {
    const byte = data[i]!;
    crc = CRC32_TABLE[(crc ^ byte) & 0xff]! ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

export function isPng(bytes: Uint8Array): boolean {
  if (bytes.length < PNG_SIGNATURE.length) return false;
  for (let i = 0; i < PNG_SIGNATURE.length; i++) {
    if (bytes[i] !== PNG_SIGNATURE[i]) return false;
  }
  return true;
}

function readAscii(bytes: Uint8Array, offset: number, length: number): string {
  let out = '';
  for (let i = 0; i < length; i++) {
    out += String.fromCharCode(bytes[offset + i] ?? 0);
  }
  return out;
}

function extractTextPreview(type: string, data: Uint8Array): string | undefined {
  if (type !== 'tEXt' && type !== 'iTXt') return undefined;
  const decoder = new TextDecoder('utf-8', { fatal: false });
  const raw = decoder
    .decode(data.subarray(0, Math.min(data.length, 256)))
    .replace(/\0+/g, ': ')
    .replace(/[\x00-\x1f\x7f]/g, ' ')
    .trim();
  if (!raw) return undefined;
  return raw.length > 140 ? `${raw.slice(0, 140)}…` : raw;
}

/**
 * Walks every chunk in a PNG binary buffer, validates CRC32 integrity,
 * and flags privacy-sensitive metadata chunks.
 */
export function parsePngChunks(bytes: Uint8Array): BinaryChunkInfo[] {
  if (!isPng(bytes)) return [];

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const chunks: BinaryChunkInfo[] = [];
  let offset = 8;

  while (offset + 12 <= bytes.length) {
    const length = view.getUint32(offset, false);
    const type = readAscii(bytes, offset + 4, 4);
    const dataStart = offset + 8;
    const dataEnd = dataStart + length;
    const crcOffset = dataEnd;

    if (crcOffset + 4 > bytes.length) {
      // Truncated chunk; stop safely
      chunks.push({
        type,
        offset,
        length,
        isPrivacyMetadata: PRIVACY_PNG_CHUNKS.has(type),
        isValidCrc: false,
        preview: 'Truncated chunk',
      });
      break;
    }

    const storedCrc = view.getUint32(crcOffset, false);
    const computedCrc = crc32(bytes, offset + 4, dataEnd);
    const chunkData = bytes.subarray(dataStart, dataEnd);

    chunks.push({
      type,
      offset,
      length,
      isPrivacyMetadata: PRIVACY_PNG_CHUNKS.has(type),
      isValidCrc: storedCrc === computedCrc,
      preview: extractTextPreview(type, chunkData),
    });

    offset = crcOffset + 4;
    if (type === 'IEND') break;
  }

  return chunks;
}
