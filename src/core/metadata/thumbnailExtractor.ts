import exifr from 'exifr';
import type { ExtractedThumbnail } from '../../types/metadata';

/**
 * Reads JPEG width/height directly from SOF0/SOF2 headers without DOM Image decoding.
 */
function parseJpegDimensions(
  bytes: Uint8Array
): { width: number; height: number } | undefined {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) {
    return undefined;
  }
  let offset = 2;
  while (offset + 4 < bytes.length) {
    if (bytes[offset] !== 0xff) {
      offset++;
      continue;
    }
    while (offset < bytes.length && bytes[offset] === 0xff) offset++;
    if (offset >= bytes.length) break;

    const marker = bytes[offset]!;
    offset++;

    if (marker === 0xd9 || marker === 0xda) break;
    if ((marker >= 0xd0 && marker <= 0xd8) || marker === 0x01) continue;

    if (offset + 2 > bytes.length) break;
    const len = (bytes[offset]! << 8) | bytes[offset + 1]!;
    if (len < 2 || offset + len > bytes.length) break;

    // SOF0 (Baseline), SOF1 (Extended), SOF2 (Progressive)
    if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
      if (offset + 7 <= bytes.length) {
        const height = (bytes[offset + 3]! << 8) | bytes[offset + 4]!;
        const width = (bytes[offset + 5]! << 8) | bytes[offset + 6]!;
        return { width, height };
      }
      break;
    }
    offset += len;
  }
  return undefined;
}

/**
 * Extracts embedded EXIF IFD1 thumbnails (which frequently preserve the
 * original uncropped image after basic crops).
 */
export async function extractEmbeddedThumbnail(
  bytes: Uint8Array
): Promise<ExtractedThumbnail | undefined> {
  try {
    const thumb = await exifr.thumbnail(bytes);
    if (!thumb || thumb.byteLength < 64) {
      return undefined;
    }

    const thumbBytes = new Uint8Array(thumb);
    // Validate JPEG signature on extracted thumbnail
    if (thumbBytes[0] !== 0xff || thumbBytes[1] !== 0xd8) {
      return undefined;
    }

    const dims = parseJpegDimensions(thumbBytes);
    return {
      bytes: thumbBytes,
      mimeType: 'image/jpeg',
      sizeBytes: thumbBytes.byteLength,
      width: dims?.width,
      height: dims?.height,
    };
  } catch {
    return undefined;
  }
}
