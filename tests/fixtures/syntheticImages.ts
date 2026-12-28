import { crc32 } from '../../src/core/binary/pngChunks';
import type { RawPixelBuffer } from '../../src/types/image';
import type { ParsedMetadata } from '../../src/types/metadata';

const PNG_SIGNATURE = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);

export function createSolidPixels(
  width: number,
  height: number,
  rgba: readonly [number, number, number, number] = [255, 255, 255, 255]
): RawPixelBuffer {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < data.length; i += 4) {
    data[i] = rgba[0];
    data[i + 1] = rgba[1];
    data[i + 2] = rgba[2];
    data[i + 3] = rgba[3];
  }
  return { data, width, height };
}

export function createGradientPixels(
  width: number,
  height: number
): RawPixelBuffer {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      data[idx] = Math.round((x / Math.max(1, width - 1)) * 255);
      data[idx + 1] = Math.round((y / Math.max(1, height - 1)) * 255);
      data[idx + 2] = Math.round(((x + y) / Math.max(1, width + height - 2)) * 255);
      data[idx + 3] = 255;
    }
  }
  return { data, width, height };
}

export function createSineWavePixels(
  width: number,
  height: number,
  cyclesX: number,
  cyclesY = 0,
  amplitude = 60,
  offset = 128
): RawPixelBuffer {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const phase =
        2 * Math.PI * ((cyclesX * x) / width + (cyclesY * y) / height);
      const val = Math.max(0, Math.min(255, Math.round(offset + amplitude * Math.cos(phase))));
      const idx = (y * width + x) * 4;
      data[idx] = val;
      data[idx + 1] = val;
      data[idx + 2] = val;
      data[idx + 3] = 255;
    }
  }
  return { data, width, height };
}

export function makePngChunk(
  type: string,
  data: Uint8Array,
  corruptCrc = false
): Uint8Array {
  if (type.length !== 4) {
    throw new Error(`PNG chunk type must be 4 ASCII chars (got "${type}").`);
  }
  const chunk = new Uint8Array(12 + data.byteLength);
  const view = new DataView(chunk.buffer);
  view.setUint32(0, data.byteLength, false);

  for (let i = 0; i < 4; i++) {
    chunk[4 + i] = type.charCodeAt(i);
  }
  chunk.set(data, 8);

  const checksum = crc32(chunk, 4, 8 + data.byteLength);
  view.setUint32(8 + data.byteLength, corruptCrc ? (checksum ^ 0xffffffff) >>> 0 : checksum, false);
  return chunk;
}

export function buildSyntheticPng(chunks: Uint8Array[]): Uint8Array {
  const total =
    PNG_SIGNATURE.byteLength +
    chunks.reduce((sum, c) => sum + c.byteLength, 0);
  const out = new Uint8Array(total);
  out.set(PNG_SIGNATURE, 0);
  let offset = PNG_SIGNATURE.byteLength;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.byteLength;
  }
  return out;
}

export function makeIhdrChunk(width = 1, height = 1): Uint8Array {
  const data = new Uint8Array(13);
  const view = new DataView(data.buffer);
  view.setUint32(0, width, false);
  view.setUint32(4, height, false);
  data[8] = 8; // bit depth
  data[9] = 6; // RGBA
  data[10] = 0; // compression
  data[11] = 0; // filter
  data[12] = 0; // interlace
  return makePngChunk('IHDR', data);
}

export function buildMinimalCleanPng(): Uint8Array {
  return buildSyntheticPng([
    makeIhdrChunk(1, 1),
    makePngChunk('IDAT', new Uint8Array([0x78, 0x9c, 0x63, 0x00, 0x00, 0x00, 0x02, 0x00, 0x01])),
    makePngChunk('IEND', new Uint8Array(0)),
  ]);
}

export function makeTextChunkData(keyword: string, text: string): Uint8Array {
  const enc = new TextEncoder();
  const kBytes = enc.encode(keyword);
  const tBytes = enc.encode(text);
  const data = new Uint8Array(kBytes.byteLength + 1 + tBytes.byteLength);
  data.set(kBytes, 0);
  data[kBytes.byteLength] = 0;
  data.set(tBytes, kBytes.byteLength + 1);
  return data;
}

export function buildLeakyPngWithText(keyword: string, text: string): Uint8Array {
  return buildSyntheticPng([
    makeIhdrChunk(1, 1),
    makePngChunk('tEXt', makeTextChunkData(keyword, text)),
    makePngChunk('IDAT', new Uint8Array([0x78, 0x9c, 0x63, 0x00, 0x00, 0x00, 0x02, 0x00, 0x01])),
    makePngChunk('IEND', new Uint8Array(0)),
  ]);
}

export function makeJpegSegment(marker: number, payload: Uint8Array): Uint8Array {
  const len = payload.byteLength + 2;
  const seg = new Uint8Array(2 + len);
  seg[0] = 0xff;
  seg[1] = marker;
  seg[2] = (len >> 8) & 0xff;
  seg[3] = len & 0xff;
  seg.set(payload, 4);
  return seg;
}

export function buildSyntheticJpeg(
  segments: Uint8Array[],
  opts?: { includeSos?: boolean; paddingBeforeFirst?: number }
): Uint8Array {
  const includeSos = opts?.includeSos ?? true;
  const pad = opts?.paddingBeforeFirst ?? 0;
  const parts: Uint8Array[] = [new Uint8Array([0xff, 0xd8])];

  if (pad > 0) {
    const pads = new Uint8Array(pad);
    pads.fill(0xff);
    parts.push(pads);
  }

  parts.push(...segments);

  if (includeSos) {
    parts.push(new Uint8Array([0xff, 0xda, 0x00, 0x02, 0x11, 0x22, 0xff, 0xd9]));
  } else {
    parts.push(new Uint8Array([0xff, 0xd9]));
  }

  const total = parts.reduce((sum, p) => sum + p.byteLength, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const p of parts) {
    out.set(p, offset);
    offset += p.byteLength;
  }
  return out;
}

export function createMockMetadata(
  overrides: Partial<ParsedMetadata> = {}
): ParsedMetadata {
  return {
    format: 'jpeg',
    fileSizeBytes: 1024,
    entries: [],
    rawTags: {},
    binaryChunks: [],
    totalTagCount: 0,
    ...overrides,
  };
}
