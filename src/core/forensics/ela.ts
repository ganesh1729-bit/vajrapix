import type { RawPixelBuffer } from '../../types/image';
import { decodeImageToRawPixels, encodeRawPixelsToBuffer } from '../sanitizer/stripAndExport';

// JPEG has no alpha. Use the same opaque reference for both encoding and comparison.
export function whiteMatte(src: RawPixelBuffer): RawPixelBuffer {
  const data = src.data.slice();
  for (let i = 0; i < data.length; i += 4) {
    const alpha = data[i + 3]! / 255;
    if (alpha === 1) continue;
    for (let c = i; c < i + 3; c++) data[c] = 255 + (data[c]! - 255) * alpha;
    data[i + 3] = 255;
  }
  return { ...src, data };
}

export function jpegDifference(
  reference: RawPixelBuffer, compressed: RawPixelBuffer, gain: number
): RawPixelBuffer {
  const { width, height } = reference;
  if (width !== compressed.width || height !== compressed.height) {
    throw new Error('JPEG recompression changed dimensions. The error map cannot be aligned.');
  }
  const data = new Uint8ClampedArray(reference.data.length);
  for (let i = 0; i < data.length; i += 4) {
    for (let c = i; c < i + 3; c++) {
      data[c] = Math.abs(reference.data[c]! - compressed.data[c]!) * gain;
    }
    data[i + 3] = 255;
  }
  return { width, height, data };
}

export async function applyEla(
  src: RawPixelBuffer, quality: number, gain: number
): Promise<RawPixelBuffer> {
  if (!(quality >= 0.1 && quality <= 1 && gain >= 1 && gain <= 64)) {
    throw new Error('Choose JPEG quality from 10–100% and gain from 1–64×.');
  }
  const reference = whiteMatte(src);
  const jpeg = await encodeRawPixelsToBuffer(reference, 'image/jpeg', quality);
  return jpegDifference(reference, await decodeImageToRawPixels(jpeg), gain);
}
