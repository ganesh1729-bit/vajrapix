import { omitGeneratedProfiles } from '../src/core/sanitizer/generatedProfiles';
import { describe, expect, it } from 'vitest';
import { checkEncodedType, computeTargetDimensions } from '../src/core/sanitizer/stripAndExport';
import { verifyCleanedImage } from '../src/core/sanitizer/verifyClean';
import { buildMinimalCleanPng, createMockMetadata } from './fixtures/syntheticImages';

describe('Sanitizer export guards', () => {
  it('refuses empty blobs and browser format fallbacks', () => {
    const png = new Blob(['x'], { type: 'image/png' });
    expect(() => checkEncodedType(png, 'image/png')).not.toThrow();
    expect(() => checkEncodedType(png, 'image/webp')).toThrow(/format/);
    expect(() => checkEncodedType(new Blob([], { type: 'image/png' }), 'image/png')).toThrow();
  });

  it('rejects truncated WebP payloads even with a matching RIFF size', async () => {
    const file = new Uint8Array(26);
    file.set(new TextEncoder().encode('RIFF'));
    file[4] = file.length - 8;
    file.set(new TextEncoder().encode('WEBPVP8L'), 8);
    file[20] = 0x2f;
    for (const length of [3, 14]) {
      file[16] = length;
      const proof = await verifyCleanedImage(createMockMetadata({}), file.buffer);
      expect(proof.isVerifiedClean).toBe(false);
    }
  });

  it('rejects invalid custom dimensions and supports one-sided bounds', () => {
    for (const maxWidth of [0, -1, 2.3, Infinity, NaN]) {
      expect(() => computeTargetDimensions(15, 12, { maxWidth })).toThrow();
    }
    expect(computeTargetDimensions(15, 12, { maxHeight: 4 })).toEqual({ width: 5, height: 4 });
  });

  it('does not give a clean verdict to unknown, truncated, damaged or appended outputs', async () => {
    const png = buildMinimalCleanPng();
    const damaged = png.slice();
    damaged[damaged.length - 1]! ^= 1;
    const appended = new Uint8Array(png.length + 2);
    appended.set(png);
    for (const bytes of [new Uint8Array(8), png.slice(0, -1), damaged, appended]) {
      const proof = await verifyCleanedImage(createMockMetadata({}), bytes.buffer);
      expect(proof.isVerifiedClean).toBe(false);
      expect(proof.residualWarnings).not.toHaveLength(0);
    }
  });
});

describe('Fresh sRGB exports', () => {
  it('omits generated ICC APP2 segments without changing JPEG data', () => {
    const profile = [255, 226, 0, 16, ...new TextEncoder().encode('ICC_PROFILE\0'), 1, 1];
    const scan = [255, 218, 0, 2, 10, 255, 0, 25, 255, 217];
    const source = new Uint8Array([255, 216, ...profile, ...scan]);
    const output = omitGeneratedProfiles(source.buffer, 'image/jpeg');
    expect([...new Uint8Array(output)]).toEqual([255, 216, ...scan]);
  });

  it('updates WebP RIFF length and clears only the ICC flag on an odd padded profile', () => {
    const text = (value: string) => [...new TextEncoder().encode(value)];
    const body = [...text('VP8 '), 2, 0, 0, 0, 11, 12];
    const bytes = new Uint8Array([
      ...text('RIFF'), 42, 0, 0, 0, ...text('WEBPVP8X'), 10, 0, 0, 0, 48, ...new Array<number>(9).fill(0),
      ...text('ICCP'), 1, 0, 0, 0, 8, 0, ...body,
    ]);
    const output = omitGeneratedProfiles(bytes.buffer, 'image/webp');
    expect(new DataView(output).getUint32(4, true)).toBe(output.byteLength - 8);
    expect(new Uint8Array(output)[20]).toBe(16);
    expect([...new Uint8Array(output, 30)]).toEqual(body);
  });
});
