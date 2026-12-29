import { encode } from 'fast-png';
import type { BrandedCoverOptions } from '../../types/v2';

// Five columns per glyph, least significant bit at the top.
const glyphs: Record<string, number[]> = {
  A: [126,9,9,9,126], B: [127,73,73,73,54], C: [62,65,65,65,34],
  D: [127,65,65,34,28], E: [127,73,73,73,65], F: [127,9,9,9,1],
  G: [62,65,73,73,122], H: [127,8,8,8,127], I: [65,65,127,65,65],
  J: [32,64,65,63,1], K: [127,8,20,34,65], L: [127,64,64,64,64],
  M: [127,2,12,2,127], N: [127,4,8,16,127], O: [62,65,65,65,62],
  P: [127,9,9,9,6], Q: [62,65,81,33,94], R: [127,9,25,41,70],
  S: [38,73,73,73,50], T: [1,1,127,1,1], U: [63,64,64,64,63],
  V: [31,32,64,32,31], W: [127,32,24,32,127], X: [99,20,8,20,99],
  Y: [3,4,120,4,3], Z: [97,81,73,69,67],
  0: [62,81,73,69,62], 1: [0,66,127,64,0], 2: [98,81,73,73,70],
  3: [34,65,73,73,54], 4: [24,20,18,127,16], 5: [39,69,69,69,57],
  6: [60,74,73,73,48], 7: [1,113,9,5,3], 8: [54,73,73,73,54],
  9: [6,73,73,41,30], ' ': [], '/': [32,16,8,4,2], '-': [8,8,8,8,8],
  '.': [0,96,96,0,0], ':': [0,54,54,0,0], '_': [64,64,64,64,64],
  '?': [2,1,81,9,6], '+': [8,8,62,8,8], '#': [20,127,20,127,20],
};

export function generateBrandedVaultCoverPng(options: Partial<BrandedCoverOptions> = {}): Uint8Array {
  const { width = 720, height = 420 } = options;
  if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) ||
      width < 160 || height < 100 || width * height > 16_000_000) {
    throw new Error('Use a cover at least 160 by 100 pixels and at most 16 megapixels.');
  }
  const data = new Uint8Array(width * height * 3);
  const background = 0x051311;
  const mint = 0x50ffb3;
  const scale = Math.min(width / 720, height / 420);
  const cx = width / 2;
  const cy = height / 2;

  function rect(x: number, y: number, w: number, h: number, color: number) {
    const right = Math.min(width, Math.round(x + w));
    const bottom = Math.min(height, Math.round(y + h));
    for (let row = Math.max(0, Math.round(y)); row < bottom; row++) {
      for (let col = Math.max(0, Math.round(x)); col < right; col++) {
        const offset = (row * width + col) * 3;
        data[offset] = color >> 16;
        data[offset + 1] = color >> 8;
        data[offset + 2] = color;
      }
    }
  }
  rect(0, 0, width, height, background);
  const step = Math.max(8, Math.round(30 * scale));
  for (let x = cx % step; x < width; x += step) rect(x, 0, 1, height, 0x0b231e);
  for (let y = cy % step; y < height; y += step) rect(0, y, width, 1, 0x0b231e);
  const inset = Math.round(14 * scale);
  for (const x of [inset, width - inset - 1]) {
    rect(x, inset, 1, height - 2 * inset, 0x238862);
  }
  for (const y of [inset, height - inset - 1]) {
    rect(inset, y, width - 2 * inset, 1, 0x238862);
  }
  const arm = Math.round(22 * scale);
  for (const x of [inset, width - inset - arm]) {
    for (const y of [inset, height - inset - arm]) {
      rect(x, y === inset ? y : y + arm - 1, arm, 1, mint);
      rect(x === inset ? x : x + arm - 1, y, 1, arm, mint);
    }
  }

  // Stepped shackle, solid lock body and cut-out keyhole.
  function box(x: number, y: number, w: number, h: number, color = mint) {
    rect(cx + x * scale, cy + y * scale, w * scale, h * scale, color);
  }
  box(-18, -133, 36, 10);
  for (const side of [-1, 1]) {
    box(side * 20 - 6, -127, 12, 12);
    box(side * 26 - 5, -119, 10, 32);
  }
  box(-43, -90, 86, 58);
  box(-9, -78, 18, 18, background);
  box(-4, -61, 8, 16, background);

  function label(value: string, y: number, size: number, color: number) {
    const text = Array.from(value.toUpperCase());
    const available = width - 4 * inset;
    const unit = Math.max(1, Math.min(Math.round(size * scale), Math.floor(available / (6 * text.length))));
    const limit = Math.floor(available / (6 * unit));
    const line = text.length > limit ? [...text.slice(0, limit - 3), '.', '.', '.'] : text;
    const left = Math.round(cx - (line.length * 6 - 1) * unit / 2);
    const top = Math.round(cy + y * scale - 3.5 * unit);
    line.forEach((char, index) => {
      (glyphs[char] ?? glyphs['?']!).forEach((bits, col) => {
        for (let row = 0; row < 7; row++) {
          if (bits & (1 << row)) rect(left + (6 * index + col) * unit, top + row * unit, unit, unit, color);
        }
      });
    });
  }
  label('VAJRAPIX // LOCKED VAULT', 15, 4, 0xe2fff2);
  label(options.subtitle ?? 'OPEN WITH VAJRAPIX TO UNLOCK', 65, 2, 0x9acaba);
  if (options.fingerprintHint) label(options.fingerprintHint, 103, 2, 0x9acaba);
  label(options.badgeText ?? 'AES-256-GCM // VJIM', 151, 2, mint);
  return encode({ width, height, data, channels: 3, depth: 8 });
}
