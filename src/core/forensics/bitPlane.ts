import type { RawPixelBuffer } from '../../types/image';

/**
 * Extracts a single bit plane (0 = LSB .. 7 = MSB) from RGBA pixel data.
 * Bit 0 and Bit 1 immediately expose 1-3 RGB unit invisible screen watermarks
 * and LSB steganography.
 */
export function extractBitPlane(
  src: RawPixelBuffer,
  bit: 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7,
  channel: 'r' | 'g' | 'b' | 'rgb' = 'rgb'
): RawPixelBuffer {
  const { data, width, height } = src;
  const out = new Uint8ClampedArray(data.length);
  const len = data.length;

  if (channel === 'rgb') {
    for (let i = 0; i < len; i += 4) {
      out[i] = ((data[i]! >> bit) & 1) * 255;
      out[i + 1] = ((data[i + 1]! >> bit) & 1) * 255;
      out[i + 2] = ((data[i + 2]! >> bit) & 1) * 255;
      out[i + 3] = 255;
    }
  } else {
    const chOffset = channel === 'r' ? 0 : channel === 'g' ? 1 : 2;
    for (let i = 0; i < len; i += 4) {
      const val = ((data[i + chOffset]! >> bit) & 1) * 255;
      out[i] = val;
      out[i + 1] = val;
      out[i + 2] = val;
      out[i + 3] = 255;
    }
  }

  return { data: out, width, height };
}
