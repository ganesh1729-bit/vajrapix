const PNG_SIG = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    t[i] = c >>> 0;
  }
  return t;
})();

function crc32(bytes: Uint8Array, start = 0, end = bytes.length): number {
  let c = 0xffffffff;
  for (let i = start; i < end; i++) {
    c = CRC_TABLE[(c ^ (bytes[i] ?? 0)) & 0xff]! ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function buildTextChunk(keyword: string, text: string): Uint8Array {
  const enc = new TextEncoder();
  const kBytes = enc.encode(keyword);
  const tBytes = enc.encode(text);
  const payloadLen = kBytes.byteLength + 1 + tBytes.byteLength;
  const chunk = new Uint8Array(12 + payloadLen);
  const view = new DataView(chunk.buffer);

  view.setUint32(0, payloadLen, false);
  chunk[4] = 0x74; // 't'
  chunk[5] = 0x45; // 'E'
  chunk[6] = 0x58; // 'X'
  chunk[7] = 0x74; // 't'
  chunk.set(kBytes, 8);
  chunk[8 + kBytes.byteLength] = 0;
  chunk.set(tBytes, 9 + kBytes.byteLength);

  const checksum = crc32(chunk, 4, 8 + payloadLen);
  view.setUint32(8 + payloadLen, checksum, false);
  return chunk;
}

export function injectTextChunks(pngBytes: Uint8Array, entries: ReadonlyArray<readonly [string, string]>): ArrayBuffer {
  if (pngBytes.length < 33) return pngBytes.slice().buffer;
  for (let i = 0; i < PNG_SIG.length; i++) {
    if (pngBytes[i] !== PNG_SIG[i]) return pngBytes.slice().buffer;
  }

  // Insert right after the first IHDR chunk (offset 8 + 4 len + 4 type + 13 data + 4 crc = 33)
  const insertAt = 33;
  const chunks = entries.map(([k, v]) => buildTextChunk(k, v));
  const extraBytes = chunks.reduce((sum, ch) => sum + ch.byteLength, 0);

  const merged = new Uint8Array(pngBytes.byteLength + extraBytes);
  merged.set(pngBytes.subarray(0, insertAt), 0);
  let cursor = insertAt;
  for (const ch of chunks) {
    merged.set(ch, cursor);
    cursor += ch.byteLength;
  }
  merged.set(pngBytes.subarray(insertAt), cursor);
  return merged.buffer;
}
