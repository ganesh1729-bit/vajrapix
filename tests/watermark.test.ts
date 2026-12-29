import { describe, expect, it } from 'vitest';
import { encodeExactPng, decodeExactPng } from '../src/core/watermark/exactPng';
import { calculateLsbCapacity, decodeLsbWatermark, encodeLsbWatermark } from '../src/core/watermark/lsbCodec';
import { fitAnchor } from '../src/core/watermark/visibleOverlay';
import { createSolidPixels } from './fixtures/syntheticImages';
import { decode } from 'fast-png';

describe('Lossless PNG carrier', () => {
  for (const bitsPerChannel of [1, 2] as const) {
    for (const passphrase of ['', '  password 🔓  ']) {
      it(`round trips ${bitsPerChannel} bits with encryption=${!!passphrase} through PNG bytes`, async () => {
        const source = createSolidPixels(64, 32, [255, 255, 255, 255]);
        source.data.set([125, 27, 81, 0, 1, 250, 23, 19, 122, 255, 50, 254]);
        const message = '\uFEFF你好 💧 नमस्ते';
        const { pixels } = await encodeLsbWatermark(source, { message, passphrase, bitsPerChannel });
        const png = encodeExactPng(pixels);
        const imported = decodeExactPng(png)!;
        expect(imported.data).toEqual(pixels.data);
        expect(Array.from(decode(png, { checkCrc: true }).data)).toEqual(Array.from(pixels.data));
        expect(await decodeLsbWatermark(imported, passphrase)).toMatchObject({
          found: true, bitsPerChannel, message, isEncrypted: !!passphrase,
        });
        if (passphrase) {
          expect((await decodeLsbWatermark(imported, passphrase.trim())).requiresPassphrase).toBe(true);
        }
      });
    }
    it(`fills all bytes at ${bitsPerChannel} bits on pure white`, async () => {
      const source = createSolidPixels(19, 23, [255, 255, 255, 255]);
      const message = 'w'.repeat(calculateLsbCapacity(source, bitsPerChannel).maxBytes);
      const { pixels } = await encodeLsbWatermark(source, { message, bitsPerChannel });
      const png = encodeExactPng(pixels);
      expect((await decodeLsbWatermark(decodeExactPng(png)!)).message).toBe(message);
    });
  }
  it('rejects unrelated, corrupted and truncated PNG streams', () => {
    const png = encodeExactPng(createSolidPixels(8, 8, [255, 255, 255, 255]));
    expect(decodeExactPng(png.slice(0, 5))).toBeNull();
    expect(decodeExactPng(png.slice(0, -1))).toBeNull();
    new Uint8Array(png)[41] = 0;
    expect(decodeExactPng(png)).toBeNull();
  });
});

describe('Single watermark placement', () => {
  it('anchors rotated bounds inside the requested margin', () => {
    expect(fitAnchor(200, 100, 50, 20, Math.PI / 2, 'bottom-right', 10))
      .toEqual({ x: 180, y: 65, scale: 1 });
    expect(fitAnchor(200, 100, 50, 20, 0, 'top', 10)).toEqual({ x: 100, y: 20, scale: 1 });
    expect(fitAnchor(200, 100, 50, 20, 0, 'left', 10)).toEqual({ x: 35, y: 50, scale: 1 });
  });
  it('fits an oversized stamp to the available area', () => {
    expect(fitAnchor(200, 100, 360, 100, 0, 'center', 10)).toEqual({ x: 100, y: 50, scale: 0.5 });
  });
});
