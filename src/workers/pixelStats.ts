import type { RawPixelBuffer } from '../types/image';
import type { PixelStats } from '../types/metadata';

function gcd(a: number, b: number): number {
  while (b) [a, b] = [b, a % b];
  return a;
}

export function pixelStats({ width, height, data }: RawPixelBuffer): PixelStats {
  const buckets = () => new Array<number>(256).fill(0);
  const histogram = { r: buckets(), g: buckets(), b: buckets() };
  let hasAlpha = false;
  for (let i = 0; i < data.length; i += 4) {
    histogram.r[data[i]!]!++;
    histogram.g[data[i + 1]!]!++;
    histogram.b[data[i + 2]!]!++;
    if (data[i + 3] !== 255) hasAlpha = true;
  }
  const divisor = gcd(width, height);
  return {
    width, height, histogram, hasAlpha,
    megapixels: (width * height) / 1_000_000,
    aspectRatio: [width / divisor, height / divisor].join(':'),
  };
}
