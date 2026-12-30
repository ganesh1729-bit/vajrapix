import { decode } from 'fast-png';
import { unzipSync } from 'fflate';
import { describe, expect, it, vi } from 'vitest';
import { batchPipeline } from '../src/core/batch/batchPipeline';
import { v2 } from '../src/workers/v2';
import { readBatchFiles } from '../src/components/common/readBatchFiles';
import { parsePngChunks } from '../src/core/binary/pngChunks';
import { compressImage } from '../src/core/compress/compressor';
import { generateBrandedVaultCoverPng } from '../src/core/vault/brandedCover';
import { createPolyglotPng, extractVjFromPolyglotPng } from '../src/core/vault/polyglotPng';
import type { ImageDimensions } from '../src/types/image';
import type { BatchProgress } from '../src/types/v2';

function mockEncoder() {
  return {
    width: 1600, height: 900,
    encode: vi.fn(async (_size: ImageDimensions, quality: number | null) =>
      new ArrayBuffer(100 + Math.round((quality ?? 1) * 1000))),
  };
}

describe('local compression', () => {
  const input = new ArrayBuffer(2000);
  const settings = { format: 'image/webp', stripMetadata: true } as const;

  it('resizes within both limits and honors the requested quality', async () => {
    const encoder = mockEncoder();
    const result = await compressImage(input, {
      ...settings, mode: 'quality', quality: 0.8, maxWidth: 1000, maxHeight: 450,
    }, encoder);
    expect(encoder.encode).toHaveBeenCalledExactlyOnceWith({ width: 800, height: 450 }, 0.8);
    expect(result).toMatchObject({
      width: 800, height: 450, mimeType: 'image/webp', originalBytes: 2000,
      compressedBytes: 900, achievedQuality: 0.8, savingsPercent: 55, hitTarget: null,
    });
  });

  it('keeps the highest fitting probe within eight encodes', async () => {
    const encoder = mockEncoder();
    const result = await compressImage(input, {
      ...settings, mode: 'target-size', targetBytes: 707,
    }, encoder);
    expect(result.hitTarget).toBe(true);
    expect(result.bytes.byteLength).toBeLessThanOrEqual(707);
    expect(result.achievedQuality).toBeGreaterThan(0.592);
    const probes = encoder.encode.mock.calls.map(([, q]) => q!);
    expect(probes.length).toBeLessThanOrEqual(8);
    expect(result.achievedQuality).toBe(Math.max(...probes.filter(q => Math.round(q * 1000) <= 607)));
  });

  it.each([[1080, 0.98, true], [150, 0.05, true], [149, 0.05, false]] as const)(
    'handles a target of %i bytes at the search boundaries', async (targetBytes, achievedQuality, hitTarget) => {
      const result = await compressImage(input, {
        ...settings, mode: 'target-size', targetBytes, maxWidth: 2000,
      }, mockEncoder());
      expect(result).toMatchObject({ achievedQuality, hitTarget, width: 1600, height: 900 });
      if (!hitTarget) expect(result.note).toMatch(/minimum quality/);
    },
  );

  it('reports oversized lossless PNG without repeating the same encode', async () => {
    const encoder = mockEncoder();
    const result = await compressImage(input, {
      ...settings, mode: 'target-size', format: 'image/png', targetBytes: 800,
    }, encoder);
    expect(encoder.encode).toHaveBeenCalledTimes(1);
    expect(result).toMatchObject({ hitTarget: false, achievedQuality: null, compressedBytes: 1100 });
    expect(result.note).toMatch(/WebP.*JPEG/);
  });
});

describe('branded vault cover', () => {
  it('produces a deterministic decodable PNG with no trailer until packaging', () => {
    const cover = generateBrandedVaultCoverPng();
    expect(cover).toEqual(generateBrandedVaultCoverPng());
    expect([...cover.slice(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
    const chunks = parsePngChunks(cover);
    expect(chunks.every(chunk => chunk.isValidCrc)).toBe(true);
    expect(chunks.at(-1)).toMatchObject({ type: 'IEND', length: 0, offset: cover.length - 12 });
    const image = decode(cover);
    expect([image.width, image.height]).toEqual([720, 420]);
    expect(new Set(image.data).size).toBeGreaterThan(5);
    expect(extractVjFromPolyglotPng(cover)).toBeNull();
    const vault = Uint8Array.of(86, 74, 73, 77, 1, 0, 255, 20);
    const packed = createPolyglotPng(cover, vault);
    expect(packed.slice(0, cover.length)).toEqual(cover);
    expect(extractVjFromPolyglotPng(packed)).toEqual(vault);
  });

  it('renders optional public labels at custom dimensions', () => {
    const size = { width: 360, height: 210 };
    const cover = generateBrandedVaultCoverPng({
      ...size, subtitle: 'Local', badgeText: 'VJ', fingerprintHint: 'AB:42',
    });
    expect(cover).not.toEqual(generateBrandedVaultCoverPng(size));
    expect(decode(cover)).toMatchObject(size);
  });
});

describe('batch pipeline', () => {
  it('F5 preserves order and progress when a file becomes unreadable', async () => {
    const files = ['a', 'b', 'c'].map(name => new File([name], name));
    vi.spyOn(files[1]!, 'arrayBuffer').mockRejectedValue(new Error('NotReadableError'));
    const inputs = await readBatchFiles(files, () => true);
    const progress: number[] = [];
    const result = await batchPipeline(inputs!, e => ({ outputName: e.filename, bytes: e.bytes }),
      p => progress.push(p.completed));
    expect(result.items.map(item => item.ok)).toEqual([true, false, true]);
    expect(result.items[1]).toMatchObject({ id: '1', originalBytes: 1, error: expect.stringMatching(/read/) });
    expect(progress).toEqual([1, 2, 3]);
    expect(Object.keys(unzipSync(new Uint8Array(result.zipBytes!)))).toEqual(['a', 'c']);
    expect(await readBatchFiles(files, () => false)).toBeNull();
  });

  it.each(['.png', '.vj'])('F6 keeps %s after truncation and collision numbering', async extension => {
    const outputName = 'x'.repeat(196) + '.jpg' + extension;
    const result = await batchPipeline(entries.slice(0, 2), e => ({ outputName, bytes: e.bytes }));
    const names = Object.keys(unzipSync(new Uint8Array(result.zipBytes!)));
    expect(names).toHaveLength(2);
    expect(names.every(n => n.length <= 200 && n.endsWith(extension))).toBe(true);
    expect(names[1]!.endsWith(' (1)' + extension)).toBe(true);
  });

  it('F2 rejects vault names and native or embedded VJIM before image decoding', async () => {
    const cover = generateBrandedVaultCoverPng();
    const vault = new TextEncoder().encode('VJIMpayload');
    const packed = createPolyglotPng(cover, vault);
    const inputs = [cover, vault, packed, packed].map((bytes, i) => ({
      id: String(i), filename: ['a.VJ.PNG', 'raw.jpg', 'renamed.png', 'a.vj.png'][i]!,
      mimeType: 'image/png', bytes: bytes.slice().buffer,
    }));
    const result = await v2.runBatchPipeline(inputs, { task: 'sanitize', format: 'image/png', password: '' }, vi.fn());
    expect(result.zipBytes).toBeNull();
    for (const item of result.items) expect(item).toMatchObject({ ok: false, error: expect.stringMatching(/Vault skipped/) });
  });

  const entries = ['../photo.png', 'bad', 'C:\\..\\photo.png', 'photo.png', '..'].map((filename, i) => ({
    filename, id: String(i), mimeType: 'image/png', bytes: Uint8Array.of(i).buffer,
  }));

  it('continues sequentially after failure and stores exact bytes under safe unique names', async () => {
    const progress: BatchProgress[] = [];
    const events: string[] = [];
    const result = await batchPipeline(entries, async entry => {
      events.push('start' + entry.id);
      await Promise.resolve();
      events.push('end' + entry.id);
      if (entry.id === '1') throw new Error('Unreadable image');
      return { outputName: entry.filename, bytes: Uint8Array.of(Number(entry.id), 255).buffer };
    }, event => progress.push(event));
    expect(events).toEqual(entries.flatMap(({ id }) => ['start' + id, 'end' + id]));
    expect(progress).toEqual(entries.map(({ id, filename }, i) => ({
      total: 5, completed: i + 1, currentId: id, currentFilename: filename,
    })));
    expect(result).toMatchObject({ succeeded: 4, failed: 1, totalInputBytes: 5, totalOutputBytes: 8 });
    expect(result.items[1]).toMatchObject({ ok: false, error: 'Unreadable image', outputBytes: 0 });
    const zip = new Uint8Array(result.zipBytes!);
    const methods: number[] = [];
    const files = unzipSync(zip, { filter: file => { methods.push(file.compression); return true; } });
    expect(methods).toEqual([0, 0, 0, 0]);
    expect(files).toEqual({
      'photo.png': Uint8Array.of(0, 255),
      'photo (1).png': Uint8Array.of(2, 255),
      'photo (2).png': Uint8Array.of(3, 255),
      output: Uint8Array.of(4, 255),
    });
  });

  it('skips ZIP creation when nothing succeeds', async () => {
    const result = await batchPipeline(entries, () => { throw new Error('Unsupported'); });
    expect(result).toMatchObject({ succeeded: 0, failed: entries.length, zipBytes: null, totalOutputBytes: 0 });
  });
});
