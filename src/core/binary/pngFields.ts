import { unzlibSync } from 'fflate';

const utf8 = new TextDecoder();
const latin = new TextDecoder('latin1');

export function pngPreview(type: string, data: Uint8Array, remaining: number): string | undefined {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const limit = Math.min(remaining, 512 * 1024);
  try {
    switch (type) {
      case 'IHDR': return `${view.getUint32(0)} × ${view.getUint32(4)}, ${data[8]} bits, color type ${data[9]}`;
      case 'pHYs': return [view.getUint32(0), '×', view.getUint32(4), data[8] ? 'px/m' : 'unitless'].join(' ');
      case 'gAMA': return String(view.getUint32(0) / 100000);
      case 'cHRM': return 'White, R, G, B (xy) ' + Array.from({ length: 8 }, (_, i) => view.getUint32(i * 4) / 100000).join(', ');
      case 'tIME': {
        const fields = Array.from(data.subarray(2, 7), b => String(b).padStart(2, '0'));
        return [view.getUint16(0), ...fields.slice(0, 2)].join('-') + ' ' + fields.slice(2).join(':') + ' UTC';
      }
      case 'eXIf': return 'EXIF / TIFF ' + latin.decode(data.subarray(0, 2));
      case 'caBX': return 'C2PA / JUMBF container';
    }
    if (!['tEXt', 'zTXt', 'iTXt', 'iCCP'].includes(type)) return;
    const end = data.indexOf(0);
    if (end < 1 || end > 79) return 'Invalid PNG keyword';
    const name = latin.decode(data.subarray(0, end));
    let offset = end + 1;
    const compressed = type === 'zTXt' || type === 'iCCP' || (type === 'iTXt' && data[offset] === 1);
    if (type === 'iTXt') {
      offset += 2;
      for (let i = 0; i < 2; i++) {
        offset = data.indexOf(0, offset) + 1;
        if (!offset) return name + ' (malformed iTXt)';
      }
    } else if (compressed) offset++;
    const payload = data.subarray(offset);
    // fflate's fixed output buffer prevents tiny compressed tags exhausting memory.
    const bytes = compressed ? unzlibSync(payload, { out: new Uint8Array(limit + 1) }) : payload;
    if (type === 'iCCP') return name + ' / ICC ' + latin.decode(bytes.subarray(12, 24));
    const body = bytes.subarray(0, limit);
    const text = utf8.decode(body);
    return name + ': ' + (type !== 'iTXt' && text.includes('\ufffd') ? latin.decode(body) : text)
      + (bytes.length > limit ? ' … [truncated]' : '');
  } catch {
    return 'Unreadable ' + type + ' data';
  }
}
