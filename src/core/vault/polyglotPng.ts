import { crc32, isPng } from '../binary/pngChunks';
import { VJ_SIGNATURE } from '../../types/vault';

// Walk length-prefixed chunks so IEND in compressed data cannot terminate the cover.
function pngEnd(bytes: Uint8Array): number | null {
  if (!isPng(bytes)) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let hasData = false;
  for (let offset = 8; offset + 12 <= bytes.length;) {
    const length = view.getUint32(offset);
    const type = view.getUint32(offset + 4);
    const end = offset + 12 + length;
    if (length > 0x7fffffff || end > bytes.length ||
        crc32(bytes, offset + 4, end - 4) !== view.getUint32(end - 4)) return null;
    if (type === 0x49484452) { // IHDR
      if (offset !== 8 || length !== 13) return null;
    } else if (offset === 8) return null;
    if (type === 0x49444154 && length > 0) hasData = true; // IDAT
    if (type === 0x49454e44) return hasData && length === 0 ? end : null; // IEND
    offset = end;
  }
  return null;
}

/** Detect native and renamed PNG vaults without copying their payloads. */
export function hasVaultSignature(buffer: ArrayBuffer): boolean {
  const view = new DataView(buffer);
  if (buffer.byteLength < 4) return false;
  if (view.getUint32(0) === VJ_SIGNATURE) return true;
  const end = pngEnd(new Uint8Array(buffer));
  return end !== null && end + 4 <= buffer.byteLength && view.getUint32(end) === VJ_SIGNATURE;
}

export function createPolyglotPng(coverPngBytes: Uint8Array, vjBytes: Uint8Array): Uint8Array {
  const end = pngEnd(coverPngBytes);
  if (end === null) throw new Error('Choose a valid PNG cover with an intact IEND chunk.');
  if (!vjBytes.length) throw new Error('The vault is empty.');
  const output = new Uint8Array(end + vjBytes.length);
  output.set(coverPngBytes.subarray(0, end));
  output.set(vjBytes, end);
  return output;
}

/** The trailer is opaque. The vault reader must authenticate it before use. */
export function extractVjFromPolyglotPng(pngBytes: Uint8Array): Uint8Array | null {
  const end = pngEnd(pngBytes);
  return end !== null && end < pngBytes.length ? Uint8Array.from(pngBytes.subarray(end)) : null;
}
