import type { RawPixelBuffer } from '../../types/image';
import type { ColorChannel } from '../../types/forensics';

/**
 * Isolates a single RGB channel, Rec.709 luminance, or amplified chroma-difference
 * (which exposes subtle single-channel yellow/blue watermarks on neutral backgrounds).
 */
export function isolateColorChannel(
  src: RawPixelBuffer,
  channel: ColorChannel,
  invert = false
): RawPixelBuffer {
  const { data, width, height } = src;
  const out = new Uint8ClampedArray(data.length);

  for (let i = 0; i < data.length; i += 4) {
    const r = data[i]!;
    const g = data[i + 1]!;
    const b = data[i + 2]!;

    let val: number;
    switch (channel) {
      case 'r':
        val = r;
        break;
      case 'g':
        val = g;
        break;
      case 'b':
        val = b;
        break;
      case 'luminance':
        val = Math.round(0.2126 * r + 0.7152 * g + 0.0722 * b);
        break;
      case 'chroma-diff': {
        const maxC = Math.max(r, g, b);
        const minC = Math.min(r, g, b);
        val = Math.min(255, (maxC - minC) * 16);
        break;
      }
    }

    if (invert) {
      val = 255 - val;
    }

    out[i] = val;
    out[i + 1] = val;
    out[i + 2] = val;
    out[i + 3] = 255;
  }

  return { data: out, width, height };
}
