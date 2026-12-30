import { imageEngine } from '../workers/workerClient';

/**
 * Generates a realistic synthetic PNG entirely in memory (zero network calls)
 * containing:
 *  - Visible document card graphics on a #FFFFFF paper background
 *  - Subtle ±1 RGB (255 vs 254) tiled watermark text visible in Bit Plane 0 & Levels 250–255
 *  - Valid PNG `tEXt` privacy metadata chunks (Author, Software, Camera, GPS Note, Comment)
 *
 * Self-contained inside `src/utils/` so the UI never imports `src/core/` algorithms.
 */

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

function drawSubtleLsbWatermark(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  const maskCanvas = document.createElement('canvas');
  maskCanvas.width = w;
  maskCanvas.height = h;
  const mctx = maskCanvas.getContext('2d');
  if (!mctx) return;

  mctx.fillStyle = '#000000';
  mctx.fillRect(0, 0, w, h);
  mctx.save();
  mctx.translate(w / 2, h / 2);
  mctx.rotate((-24 * Math.PI) / 180);
  mctx.fillStyle = '#ffffff';
  mctx.font = '700 28px "JetBrains Mono", monospace';
  mctx.textAlign = 'center';
  mctx.textBaseline = 'middle';

  for (let y = -h; y <= h; y += 110) {
    for (let x = -w; x <= w; x += 320) {
      mctx.fillText('CONFIDENTIAL · UID-8842', x + (y % 220 === 0 ? 0 : 120), y);
    }
  }
  mctx.restore();

  const img = ctx.getImageData(0, 0, w, h);
  const mask = mctx.getImageData(0, 0, w, h);
  const d = img.data;
  const m = mask.data;

  // Flip the LSB strictly on bright white pixels (255 -> 254) so it is invisible to the eye
  // yet pops dramatically in Bit Plane 0 and Levels [250..255].
  for (let i = 0; i < d.length; i += 4) {
    const isMark = (m[i] ?? 0) > 128;
    if ((d[i] ?? 0) === 255 && (d[i + 1] ?? 0) === 255 && (d[i + 2] ?? 0) === 255) {
      const target = isMark ? 254 : 255;
      d[i] = target;
      d[i + 1] = target;
      d[i + 2] = target;
    } else if (isMark) {
      d[i] = (d[i] ?? 0) & 0xfe;
    } else {
      d[i] = (d[i] ?? 0) | 1;
    }
  }
  ctx.putImageData(img, 0, 0);
}

export async function generateSampleLeakyPng(): Promise<{
  buffer: ArrayBuffer;
  name: string;
  mimeType: string;
}> {
  const width = 960;
  const height = 640;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D context is unavailable in this browser.');
  }

  // Crisp pure #FFFFFF document sheet so Bit-0 & Levels reveal hidden watermark cleanly
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);

  // Subtle top editorial rule & mock document card
  ctx.strokeStyle = '#18181b';
  ctx.lineWidth = 2;
  ctx.strokeRect(48, 48, width - 96, height - 96);

  ctx.fillStyle = '#111113';
  ctx.fillRect(48, 48, width - 96, 68);

  ctx.fillStyle = '#10b981';
  ctx.fillRect(72, 71, 22, 22);

  ctx.fillStyle = '#f3f1ea';
  ctx.font = '700 22px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('SYNTHETIC SAMPLE · INTERNAL MEMO #042', 110, 89);

  ctx.fillStyle = '#111113';
  ctx.font = '700 34px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('Vajrapix Forensics Test Sheet', 84, 184);

  ctx.fillStyle = '#5c5852';
  ctx.font = '400 18px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('This in-memory PNG intentionally embeds mock privacy leaks so you can', 84, 226);
  ctx.fillText('test Inspector, Sanitizer, Forensics, and Watermark tools right away.', 84, 254);

  // Divider
  ctx.strokeStyle = '#d4cfc4';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(84, 290);
  ctx.lineTo(width - 84, 290);
  ctx.stroke();

  // Mock leaked table rows
  const rows: ReadonlyArray<readonly [string, string]> = [
    ['EMBEDDED CHUNKS', '5 PNG tEXt tags (Author, Software, Camera, GPS Note, Comment)'],
    ['HIDDEN MARK', 'Bit 0 pattern and hidden message. Try Watermark decode.'],
    ['TRY INSPECTOR', 'Inspect raw binary chunks & risk warnings'],
    ['TRY FORENSICS', 'Run Bit-Plane 0 or Levels [250–255] to expose UID-8842'],
  ];

  let ry = 336;
  for (const [label, desc] of rows) {
    ctx.fillStyle = '#10b981';
    ctx.fillRect(84, ry - 12, 10, 10);
    ctx.fillStyle = '#111113';
    ctx.font = '600 14px "JetBrains Mono", monospace';
    ctx.fillText(label, 106, ry - 1);
    ctx.fillStyle = '#5c5852';
    ctx.font = '400 16px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(desc, 276, ry - 1);
    ry += 50;
  }

  // Footer specimen bar
  ctx.fillStyle = '#e8e4da';
  ctx.fillRect(84, height - 126, width - 168, 44);
  ctx.fillStyle = '#111113';
  ctx.font = '500 13px "JetBrains Mono", monospace';
  ctx.fillText('0 B UPLOADED · GENERATED LOCALLY · 960×640 RGBA PNG', 108, height - 99);

  // Bake subtle ±1 LSB watermark across white paper background
  drawSubtleLsbWatermark(ctx, width, height);

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Failed to encode synthetic PNG.'))),
      'image/png'
    );
  });

  const pixels = await imageEngine.decodeImageToPixels(await blob.arrayBuffer());
  const marked = await imageEngine.encodeLsbWatermark(pixels, {
    message: 'Vajrapix sample · UID-8842',
    bitsPerChannel: 1,
  });
  const rawBytes = new Uint8Array(await imageEngine.encodePixelsToImage(marked.pixels, 'image/png'));
  const leakyBuffer = injectTextChunks(rawBytes, [
    ['Author', 'Aarav Mehta (Sample Profile)'],
    ['Software', 'Vajrapix Synthetic Generator v0.1'],
    ['Camera', 'Pixel 9 Pro · 24mm f/1.7 (Mock Tag)'],
    ['GPS', '28.613939 N, 77.209021 E (Sample Location Note)'],
    ['Comment', 'AI prompt / internal leak simulation — safe to sanitize!'],
  ]);

  return {
    buffer: leakyBuffer,
    name: 'vajrapix_sample_leaky.png',
    mimeType: 'image/png',
  };
}
