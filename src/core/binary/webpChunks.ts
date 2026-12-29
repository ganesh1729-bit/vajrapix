import type { BinaryChunkInfo } from '../../types/metadata';

const decoder = new TextDecoder();

function describe(type: string, data: Uint8Array): string | undefined {
  const v = new DataView(data.buffer, data.byteOffset, data.length);
  const u24 = (i: number) => v.getUint16(i, true) + (data[i + 2]! << 16);
  switch (type) {
    case 'VP8X':
      if (data.length >= 10) return `${u24(4)+1} × ${u24(7)+1} · flags 0x${data[0]!.toString(16)}`;
      break;
    case 'VP8L':
      if (data.length >= 5) {
        const bits = v.getUint32(1, true);
        return `Lossless ${(bits & 16383)+1} × ${((bits >>> 14) & 16383)+1}`;
      }
      break;
    case 'VP8 ':
      if (data.length >= 10) return `Lossy ${v.getUint16(6,true)&16383} × ${v.getUint16(8,true)&16383}`;
      break;
    case 'ANIM':
      if (data.length >= 6) return 'Animation loops ' + (v.getUint16(4,true) || '∞');
      break;
    case 'XMP ': return decoder.decode(data.subarray(0, 524288));
    case 'ICCP': return 'ICC ' + decoder.decode(data.subarray(12,24));
    case 'EXIF': return 'EXIF / TIFF';
  }
}

export function parseWebpChunks(bytes: Uint8Array): BinaryChunkInfo[] {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  const chunks: BinaryChunkInfo[] = [];
  if (bytes.length < 12 || v.getUint32(0) !== 0x52494646 || v.getUint32(8) !== 0x57454250) return chunks;
  const end = Math.min(bytes.length, v.getUint32(4, true) + 8);
  for (let offset = 12; offset + 8 <= end;) {
    const type = decoder.decode(bytes.subarray(offset, offset + 4));
    const length = v.getUint32(offset + 4, true);
    const next = offset + 8 + length;
    const preview = next > end ? 'Truncated chunk' : describe(type, bytes.subarray(offset + 8, next));
    chunks.push({ type, offset, length, preview, isPrivacyMetadata: ['XMP ', 'ICCP', 'EXIF', 'C2PA'].includes(type) });
    offset = next + (length % 2);
  }
  if (end < bytes.length) chunks.push({ type: 'Trailing', offset: end, length: bytes.length - end, isPrivacyMetadata: true });
  return chunks;
}
