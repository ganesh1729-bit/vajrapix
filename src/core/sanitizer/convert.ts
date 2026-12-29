import type { ConversionOptions, ConversionResult } from '../../types/image';
import { stripMetadataAndExport } from './stripAndExport';

// A single 32-bit PNG frame. ICO uses zero in a dimension byte to represent 256.
export function packIcon(png: ArrayBuffer, size: number): ArrayBuffer {
  if (!Number.isInteger(size) || size < 1 || size > 256) throw Error('Invalid icon size.');
  const bytes = new Uint8Array(22 + png.byteLength);
  const view = new DataView(bytes.buffer);
  view.setUint16(2, 1, true);
  view.setUint16(4, 1, true);
  bytes[6] = bytes[7] = size % 256;
  view.setUint16(10, 1, true);
  view.setUint16(12, 32, true);
  view.setUint32(14, png.byteLength, true);
  view.setUint32(18, 22, true);
  bytes.set(new Uint8Array(png), 22);
  return bytes.buffer;
}

export async function convertImage(input: ArrayBuffer, options: ConversionOptions): Promise<ConversionResult> {
  const { format } = options;
  if (format !== 'image/x-icon') {
    const { buffer, width, height, mimeType } = await stripMetadataAndExport(input, { ...options, format });
    return { buffer, width, height, mimeType };
  }
  const size = options.iconSize ?? 256;
  if (![16, 32, 48, 64, 128, 256].includes(size)) throw Error('Choose a supported icon size.');
  const bitmap = await createImageBitmap(new Blob([input]));
  try {
    const canvas = new OffscreenCanvas(size, size);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw Error('Icon rendering unavailable.');
    const scale = size / Math.max(bitmap.width, bitmap.height);
    const w = bitmap.width * scale;
    const h = bitmap.height * scale;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bitmap, (size - w) / 2, (size - h) / 2, w, h);
    const png = await canvas.convertToBlob({ type: 'image/png' });
    return { buffer: packIcon(await png.arrayBuffer(), size), width: size, height: size, mimeType: format };
  } finally {
    bitmap.close();
  }
}
