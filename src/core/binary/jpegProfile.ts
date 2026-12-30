import type { BinaryEvidence, BinaryChunkInfo } from '../../types/metadata';

// IJG luminance reference in the zigzag order used on disk.
const luma = [
  16,11,12,14,12,10,16,14,13,14,18,17,16,19,24,40,
  26,24,22,22,24,49,35,37,29,40,58,51,61,60,57,51,
  56,55,64,72,92,78,64,68,87,69,55,56,80,109,81,87,
  95,98,103,104,103,62,77,113,121,112,100,120,92,101,103,99,
];
const chroma = [
  17,18,18,24,21,24,47,26,26,47,99,66,56,66,99,99,
  99,99,99,99,99,99,99,99,99,99,99,99,99,99,99,99,
  99,99,99,99,99,99,99,99,99,99,99,99,99,99,99,99,
  99,99,99,99,99,99,99,99,99,99,99,99,99,99,99,99,
];

function estimateQuality(tables: { id: number; values: number[] }[]) {
  const first = tables.find(t => t.id === 0) ?? tables[0];
  if (!first) return;
  const second = tables.find(t => t.id === 1 && t !== first);
  const samples = second ? [first, second] : [first];
  let error = Infinity;
  let quality = 0;
  for (let q = 1; q <= 100; q++) {
    const scale = q < 50 ? Math.floor(5000 / q) : 200 - 2*q;
    let distance = 0;
    for (const table of samples) {
      const base = table.id === 1 ? chroma : luma;
      for (const [i, n] of base.entries()) {
        const reference = Math.max(1, Math.min(255, Math.round(n * scale / 100)));
        distance += (reference - table.values[i]!) ** 2;
      }
    }
    if (distance < error) { quality = q; error = distance; }
  }
  const rmse = Math.sqrt(error / (64 * samples.length));
  return { quality, rmse, standard: rmse === 0 && tables.length === samples.length && first.id <= 1 };
}

function sampling(data: Uint8Array) {
  if (data[5] === 1) return 'Grayscale';
  if (data[5] !== 3 || data.length < 15 || data[10] !== data[13]) return;
  const y = data[7]!, c = data[10]!;
  const horizontal = (y >> 4) / (c >> 4);
  const vertical = (y & 15) / (c & 15);
  if (horizontal === 1 && vertical === 1) return '4:4:4';
  if (horizontal === 2 && vertical === 1) return '4:2:2';
  if (horizontal === 2 && vertical === 2) return '4:2:0';
}

export function jpegProfile(bytes: Uint8Array, chunks: BinaryChunkInfo[]) {
  const result: NonNullable<BinaryEvidence['jpeg']> = { tables: [] };
  const size = chunks.find(c => c.type === 'Trailing')?.offset ?? bytes.length;
  for (const { type, offset, length } of chunks) {
    const data = bytes.subarray(offset + 4, offset + 4 + length);
    const v = new DataView(data.buffer, data.byteOffset, data.length);
    if (type.startsWith('DQT')) {
      for (let i = 0; i < data.length;) {
        const info = data[i++]!;
        const stride = 1 + (info >> 4);
        if (stride > 2 || i + stride*64 > data.length) break;
        const values = Array.from({ length: 64 }, (_, j) => stride === 1 ? data[i+j]! : v.getUint16(i+2*j));
        const id = info & 15;
        if (id <= 3 && !values.includes(0)) result.tables.push({ id, values });
        i += stride*64;
      }
    }
    if (type.startsWith('SOF') && data.length >= 6) {
      result.frame = type;
      result.bitDepth = data[0]!;
      result.subsampling = sampling(data);
      const pixels = v.getUint16(1) * v.getUint16(3);
      if (pixels) {
        result.bpp = (size*8) / pixels;
        result.compressionRatio = data[5]! * result.bitDepth / result.bpp;
      }
    }
  }
  Object.assign(result, estimateQuality(result.tables));
  return result;
}
