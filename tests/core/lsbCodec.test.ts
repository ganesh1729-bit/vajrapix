import { describe, expect, it } from 'vitest';
import {
  calculateLsbCapacity,
  decodeLsbWatermark,
  encodeLsbWatermark,
} from '../../src/core/watermark/lsbCodec';
import { createSolidPixels } from '../fixtures/syntheticImages';

describe('lsbCodec', () => {
  it('computes capacity exclusively from fully opaque pixels', () => {
    const img = createSolidPixels(10, 10, [255, 255, 255, 255]);
    // Mark 20 pixels translucent
    for (let p = 0; p < 20; p++) {
      img.data[p * 4 + 3] = 200;
    }

    const cap1 = calculateLsbCapacity(img, 1);
    const cap2 = calculateLsbCapacity(img, 2);

    expect(cap1.opaquePixelCount).toBe(80);
    expect(cap1.overheadBytes).toBe(14);
    expect(cap1.maxBytes).toBe(Math.floor((80 * 3) / 8) - 14);
    expect(cap2.maxBytes).toBe(Math.floor((80 * 3 * 2) / 8) - 14);
    expect(cap2.maxBytes).toBeGreaterThan(cap1.maxBytes);
  });

  it('round-trips ASCII and Unicode/emoji on pure #FFFFFF pixels (1-bit and 2-bit)', async () => {
    const white = createSolidPixels(32, 32, [255, 255, 255, 255]);
    const message = 'Vajrapix Confidential — ID #42 🔒🚀 नमस्ते';

    for (const bitsPerChannel of [1, 2] as const) {
      const encoded = await encodeLsbWatermark(white, { message, bitsPerChannel });
      expect(encoded.isEncrypted).toBe(false);
      expect(encoded.bitsPerChannel).toBe(bitsPerChannel);

      // Verify caller's source buffer remained untouched pure #FFFFFF
      expect(white.data[0]).toBe(255);

      const decoded = await decodeLsbWatermark(encoded.pixels);
      expect(decoded.found).toBe(true);
      expect(decoded.isEncrypted).toBe(false);
      expect(decoded.bitsPerChannel).toBe(bitsPerChannel);
      expect(decoded.message).toBe(message);
    }
  });

  it('skips translucent pixels cleanly during encode and decode', async () => {
    const img = createSolidPixels(24, 24, [255, 255, 255, 255]);
    // First 30 pixels are translucent and must NOT be modified
    for (let p = 0; p < 30; p++) {
      img.data[p * 4] = 123;
      img.data[p * 4 + 3] = 128;
    }

    const encoded = await encodeLsbWatermark(img, { message: 'Alpha safe!' });
    for (let p = 0; p < 30; p++) {
      expect(encoded.pixels.data[p * 4]).toBe(123);
      expect(encoded.pixels.data[p * 4 + 3]).toBe(128);
    }

    const decoded = await decodeLsbWatermark(encoded.pixels);
    expect(decoded.found).toBe(true);
    expect(decoded.message).toBe('Alpha safe!');
  });

  it('supports AES-256-GCM passphrase encryption, missing prompt, and wrong passphrase rejection', async () => {
    const img = createSolidPixels(48, 48, [255, 255, 255, 255]);
    const secret = 'Top-secret leak tracker: user-9918';
    const pass = 'strong-vault-passphrase!';

    const encoded = await encodeLsbWatermark(img, {
      message: secret,
      passphrase: pass,
    });
    expect(encoded.isEncrypted).toBe(true);

    // Without passphrase
    const missing = await decodeLsbWatermark(encoded.pixels);
    expect(missing.found).toBe(true);
    expect(missing.isEncrypted).toBe(true);
    expect(missing.requiresPassphrase).toBe(true);
    expect(missing.message).toBeUndefined();

    // Wrong passphrase
    const wrong = await decodeLsbWatermark(encoded.pixels, 'wrong-password');
    expect(wrong.found).toBe(true);
    expect(wrong.isEncrypted).toBe(true);
    expect(wrong.requiresPassphrase).toBe(true);
    expect(wrong.error).toBeDefined();

    // Correct passphrase
    const ok = await decodeLsbWatermark(encoded.pixels, pass);
    expect(ok.found).toBe(true);
    expect(ok.isEncrypted).toBe(true);
    expect(ok.message).toBe(secret);
    expect(ok.error).toBeUndefined();
  });

  it('detects tampered pixel payloads via CRC32 checksum mismatch', async () => {
    const img = createSolidPixels(24, 24, [255, 255, 255, 255]);
    const encoded = await encodeLsbWatermark(img, { message: 'Tamper check' });

    // Flip LSB of a pixel inside the payload region (past the 14-byte header = 112 bits ≈ 38 pixels)
    const tamperedIdx = 60 * 4;
    encoded.pixels.data[tamperedIdx] = encoded.pixels.data[tamperedIdx]! ^ 1;

    const decoded = await decodeLsbWatermark(encoded.pixels);
    expect(decoded.found).toBe(false);
    expect(decoded.error).toMatch(/checksum mismatch/i);
  });

  it('rejects empty messages and capacity overflows cleanly', async () => {
    const tiny = createSolidPixels(4, 4, [255, 255, 255, 255]);
    await expect(encodeLsbWatermark(tiny, { message: '' })).rejects.toThrow(/empty/i);
    await expect(
      encodeLsbWatermark(tiny, { message: 'This message is way too long for 16 pixels!' })
    ).rejects.toThrow(/requires .* bytes/i);
  });

  it('returns found=false cleanly on unwatermarked images', async () => {
    const clean = createSolidPixels(16, 16, [255, 255, 255, 255]);
    const res = await decodeLsbWatermark(clean);
    expect(res).toEqual({ found: false, isEncrypted: false });
  });
});
