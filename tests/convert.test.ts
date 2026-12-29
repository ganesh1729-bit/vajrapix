import { expect, it } from 'vitest';
import { packIcon } from '../src/core/sanitizer/convert';
import { buildMinimalCleanPng } from './fixtures/syntheticImages';
import { extensionForMime, formatMimeShort } from '../src/utils/format';

it('encodes the ICO directory and preserves embedded PNG bytes', () => {
  const png = buildMinimalCleanPng().slice();
  for (const size of [16, 48, 256]) {
    const icon = packIcon(png.buffer, size);
    const view = new DataView(icon);
    expect(view.getUint16(2, true)).toBe(1);
    expect(view.getUint16(4, true)).toBe(1);
    expect(view.getUint8(6)).toBe(size % 256);
    expect(view.getUint8(7)).toBe(size % 256);
    expect(view.getUint16(12, true)).toBe(32);
    expect(view.getUint32(14, true)).toBe(png.length);
    expect(new Uint8Array(icon, view.getUint32(18, true))).toEqual(png);
  }
  expect(() => packIcon(png.buffer, 257)).toThrow();
  expect(extensionForMime('image/x-icon')).toBe('ico');
  expect(formatMimeShort('image/x-icon')).toBe('ICO');
});
