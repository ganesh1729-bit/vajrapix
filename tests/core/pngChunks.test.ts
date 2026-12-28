import { describe, expect, it } from 'vitest';
import { crc32, isPng, parsePngChunks } from '../../src/core/binary/pngChunks';
import {
  buildMinimalCleanPng,
  buildSyntheticPng,
  makeIhdrChunk,
  makePngChunk,
  makeTextChunkData,
} from '../fixtures/syntheticImages';

describe('pngChunks', () => {
  it('computes the standard IEEE 802.3 CRC32 test vector', () => {
    const input = new TextEncoder().encode('123456789');
    expect(crc32(input)).toBe(0xcbf43926);
  });

  it('detects valid PNG signatures and rejects non-PNG buffers', () => {
    expect(isPng(buildMinimalCleanPng())).toBe(true);
    expect(isPng(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe(false);
    expect(isPng(new Uint8Array([137, 80, 78]))).toBe(false);
    expect(isPng(new Uint8Array(0))).toBe(false);
  });

  it('walks valid clean PNG chunks with valid CRC32 and zero privacy flags', () => {
    const png = buildMinimalCleanPng();
    const chunks = parsePngChunks(png);

    expect(chunks.map((c) => c.type)).toEqual(['IHDR', 'IDAT', 'IEND']);
    expect(chunks.every((c) => c.isValidCrc === true)).toBe(true);
    expect(chunks.every((c) => c.isPrivacyMetadata === false)).toBe(true);
    expect(chunks[0]?.offset).toBe(8);
  });

  it('flags privacy metadata chunks and extracts previews for tEXt and iTXt', () => {
    const png = buildSyntheticPng([
      makeIhdrChunk(2, 2),
      makePngChunk('tEXt', makeTextChunkData('Author', 'Jane Doe')),
      makePngChunk('iTXt', new TextEncoder().encode('Comment\0\0\0\0\0AI prompt leaked')),
      makePngChunk('eXIf', new Uint8Array([0x49, 0x49, 0x2a, 0x00])),
      makePngChunk('zTXt', new Uint8Array([0x41, 0x00, 0x00, 0x78, 0x9c])),
      makePngChunk('tIME', new Uint8Array([0x07, 0xea, 12, 29, 0, 0, 0])),
      makePngChunk('iCCP', new Uint8Array([0x73, 0x52, 0x47, 0x42, 0x00, 0x00])),
      makePngChunk('IDAT', new Uint8Array([0x00])),
      makePngChunk('IEND', new Uint8Array(0)),
    ]);

    const chunks = parsePngChunks(png);
    const byType = new Map(chunks.map((c) => [c.type, c]));

    for (const privType of ['tEXt', 'iTXt', 'eXIf', 'zTXt', 'tIME', 'iCCP']) {
      const chunk = byType.get(privType);
      expect(chunk).toBeDefined();
      expect(chunk?.isPrivacyMetadata).toBe(true);
      expect(chunk?.isValidCrc).toBe(true);
    }

    expect(byType.get('tEXt')?.preview).toContain('Author: Jane Doe');
    expect(byType.get('iTXt')?.preview).toContain('AI prompt leaked');
    expect(byType.get('IHDR')?.isPrivacyMetadata).toBe(false);
    expect(byType.get('IDAT')?.isPrivacyMetadata).toBe(false);
    expect(byType.get('IEND')?.isPrivacyMetadata).toBe(false);
  });

  it('detects tampered CRC32 checksums', () => {
    const png = buildSyntheticPng([
      makeIhdrChunk(1, 1),
      makePngChunk('tEXt', makeTextChunkData('Software', 'SecretApp'), true),
      makePngChunk('IEND', new Uint8Array(0)),
    ]);

    const chunks = parsePngChunks(png);
    const textChunk = chunks.find((c) => c.type === 'tEXt');
    expect(textChunk?.isValidCrc).toBe(false);
    expect(chunks.find((c) => c.type === 'IHDR')?.isValidCrc).toBe(true);
  });

  it('handles truncated chunks safely without throwing', () => {
    const valid = buildMinimalCleanPng();
    const truncated = valid.subarray(0, 20);
    const chunks = parsePngChunks(truncated);

    expect(chunks.length).toBe(1);
    expect(chunks[0]?.type).toBe('IHDR');
    expect(chunks[0]?.isValidCrc).toBe(false);
    expect(chunks[0]?.preview).toBe('Truncated chunk');
  });

  it('handles malicious huge chunk length without integer overflow or crash', () => {
    const bad = new Uint8Array([
      137, 80, 78, 71, 13, 10, 26, 10,
      0xff, 0xff, 0xff, 0xff,
      0x49, 0x48, 0x44, 0x52,
      0x00, 0x00, 0x00, 0x00,
    ]);
    const chunks = parsePngChunks(bad);
    expect(chunks.length).toBe(1);
    expect(chunks[0]?.isValidCrc).toBe(false);
    expect(chunks[0]?.preview).toBe('Truncated chunk');
  });
});
