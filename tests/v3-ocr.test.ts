import * as Comlink from 'comlink';
import sharp from 'sharp';
import { afterEach, expect, it, vi } from 'vitest';
import { piiBoxesToRedactionStrokes, runPiiScan } from '../src/core/ai/piiDetector';
import { redactPixels } from '../src/core/redaction/redactPixels';
import { decodeExactPng, encodeExactPng } from '../src/core/watermark/exactPng';
import { aiEngine } from '../src/workers/aiWorkerClient';
import type { RawPixelBuffer } from '../src/types/image';

// Stand in for browser createImageBitmap with an orientation-aware JPEG codec.
async function decode(bytes: ArrayBuffer) {
  const { data, info: { width, height } } = await sharp(bytes).autoOrient().ensureAlpha().raw()
    .toBuffer({ resolveWithObject: true });
  return { data: new Uint8ClampedArray(data), width, height };
}

function marker({ width, data }: RawPixelBuffer) {
  const offset = data.findIndex((v, i) => i % 4 === 1 && v < 60);
  if (offset < 0) throw new Error('Missing red marker');
  const index = (offset - 1) / 4;
  const x0 = index % width, y0 = Math.floor(index / width);
  return { x0, y0, x1: x0 + 8, y1: y0 + 8 };
}

vi.mock('../src/core/ai/runtime', () => ({
  ocrCachePath: 'test',
  resolveModel: async () => ({ model: { modelId: 'ocr' } }),
  toRawImage: async (bytes: ArrayBuffer) => {
    const image = await decode(bytes);
    return { ...image, toBlob: (type: string) => new Blob([encodeExactPng(image)], { type }) };
  },
  getPipeline: async () => ({
    modelId: 'vision', backend: 'wasm',
    pipe: async (image: RawPixelBuffer) => {
      const { x0: xmin, y0: ymin, x1: xmax, y1: ymax } = marker(image);
      return [{ label: 'person', score: 1, box: { xmin, ymin, xmax, ymax } }];
    },
  }),
}));

const create = vi.hoisted(() => vi.fn());
vi.mock('tesseract.js', () => ({ createWorker: create }));

afterEach(() => {
  aiEngine.cancel();
  vi.unstubAllGlobals();
});

it.each([1, 2, 3, 4, 5, 6, 7, 8])('aligns OCR, vision and exported blackout for EXIF %i', async orientation => {
  const jpeg = await sharp({ create: { width: 40, height: 24, channels: 3, background: 'white' } })
    .composite([{ input: { create: { width: 8, height: 8, channels: 3, background: 'red' } }, left: 0, top: 0 }])
    .jpeg({ quality: 100, chromaSubsampling: '4:4:4' }).toBuffer();
  // Little-endian TIFF orientation tag, missed by Tesseract's JPEG parser.
  const exif = Buffer.from('ffe1002245786966000049492a0008000000010012010300010000000600000000000000', 'hex');
  exif[28] = orientation;
  const input = Uint8Array.from(Buffer.concat([jpeg.subarray(0, 2), exif, jpeg.subarray(2)])).buffer;
  const source = await decode(input);
  const x = [2, 3, 6, 7].includes(orientation) ? source.width - 8 : 0;
  const y = [3, 4, 7, 8].includes(orientation) ? source.height - 8 : 0;
  expect(source.width).toBe(orientation > 4 ? 24 : 40);
  create.mockResolvedValue({
    terminate: vi.fn(),
    recognize: async (blob: Blob) => {
      expect(blob.type).toBe('image/png');
      const image = decodeExactPng(await blob.arrayBuffer())!;
      const words = [{ text: 'secret@example.org', bbox: marker(image) }];
      return { data: { blocks: [{ paragraphs: [{ lines: [{ words, confidence: 95 }] }] }] } };
    },
  });
  for (const vision of [false, true]) {
    const { boxes } = await runPiiScan(input, { vision });
    expect(boxes.map(box => box.source)).toEqual(vision ? ['vision', 'ocr'] : ['ocr']);
    for (const box of boxes) {
      expect(box).toMatchObject({ x, y, width: 8, height: 8 });
      const strokes = piiBoxesToRedactionStrokes([box], 'blackout-rect', 0);
      const { pixels, report } = redactPixels(source, strokes);
      expect(report).toMatchObject({ irreversible: true, redactedPixels: 64 });
      const output = decodeExactPng(encodeExactPng(pixels))!;
      const expected = source.data.slice();
      for (let row = y; row < y + 8; row++) for (let col = x; col < x + 8; col++)
        expected.set([0, 0, 0, 255], (row * source.width + col) * 4);
      expect(output.data).toEqual(expected);
    }
  }
});

it('retires the owning worker when Tesseract fails before returning a handle', async () => {
  const terminate = vi.fn();
  vi.stubGlobal('Worker', class {
    constructor() {
      const { port1, port2 } = new MessageChannel();
      Comlink.expose({ runPiiScan }, port1);
      return Object.assign(port2, { terminate: () => {
        terminate();
        port1.close();
        port2.close();
      } });
    }
  });
  const bytes = await sharp({ create: { width: 1, height: 1, channels: 3, background: 'white' } }).png().toBuffer();
  create.mockRejectedValueOnce(new Error('load failed'))
    .mockImplementationOnce((_lang, _mode, options: { errorHandler: () => void }) => {
      options.errorHandler();
      return new Promise(() => {});
    });
  for (let i = 1; i <= 2; i++) {
    await expect(aiEngine.runPiiScan(Uint8Array.from(bytes).buffer, { vision: false }))
      .rejects.toThrow(/OCR could not load/);
    expect(terminate).toHaveBeenCalledTimes(i);
  }
});
