import type { ImageDimensions } from '../../types/image';
import type { CompressOptions, CompressResult } from '../../types/v2';
import { omitGeneratedProfiles } from '../sanitizer/generatedProfiles';
import { computeTargetDimensions } from '../sanitizer/stripAndExport';

/** Source dimensions before resizing. An injected encoder owns its source pixels. */
export interface CompressionEncoder extends ImageDimensions {
  encode(size: ImageDimensions, quality: number | null): Promise<ArrayBuffer>;
}

async function canvasEncoder(input: ArrayBuffer, options: CompressOptions): Promise<CompressionEncoder> {
  if (typeof createImageBitmap === 'undefined' || typeof OffscreenCanvas === 'undefined') {
    throw new Error('Use a browser with OffscreenCanvas support to compress images.');
  }
  const bitmap = await createImageBitmap(new Blob([input]));
  const { width, height } = bitmap;
  const { format, stripMetadata } = options;
  try {
    const size = computeTargetDimensions(width, height, options);
    const canvas = new OffscreenCanvas(size.width, size.height);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Could not prepare the image. Try smaller dimensions.');
    if (format === 'image/jpeg') {
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, size.width, size.height);
    }
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bitmap, 0, 0, size.width, size.height);

    // Reuse one resized canvas across all quality probes.
    return {
      width, height,
      async encode(_, quality) {
        const blob = await canvas.convertToBlob({ type: format, quality: quality ?? undefined });
        if (blob.type !== format || !blob.size) {
          throw new Error(`This browser could not encode ${format}. Choose another format.`);
        }
        const bytes = await blob.arrayBuffer();
        return stripMetadata && format !== 'image/avif' ? omitGeneratedProfiles(bytes, format) : bytes;
      },
    };
  } finally {
    bitmap.close();
  }
}

export async function compressImage(
  input: ArrayBuffer,
  options: CompressOptions,
  encoder?: CompressionEncoder,
): Promise<CompressResult> {
  const originalBytes = input.byteLength;
  if (!originalBytes) throw new Error('Choose a nonempty image.');
  if (options.mode === 'target-size') {
    if (!Number.isSafeInteger(options.targetBytes) || options.targetBytes < 1) {
      throw new Error('Enter a positive whole number of bytes.');
    }
  } else if (!Number.isFinite(options.quality) || options.quality < 0 || options.quality > 1) {
    throw new Error('Choose a quality between 0 and 1.');
  }

  const source = encoder ?? await canvasEncoder(input, options);
  const size = computeTargetDimensions(source.width, source.height, options);
  const png = options.format === 'image/png';
  const probe = async (quality: number | null) => {
    const bytes = await source.encode(size, quality);
    if (!bytes.byteLength) throw new Error('The encoder returned an empty image.');
    return { bytes, achievedQuality: quality };
  };

  async function select() {
    if (png) return probe(null);
    if (options.mode === 'quality') return probe(options.quality);
    const target = options.targetBytes;
    let low = 0.05;
    let high = 0.98;
    const maximum = await probe(high);
    if (maximum.bytes.byteLength <= target) return maximum;
    let best = await probe(low);
    if (best.bytes.byteLength > target) return best;
    for (let i = 0; i < 6; i++) {
      const mid = (low + high) / 2;
      const candidate = await probe(mid);
      if (candidate.bytes.byteLength <= target) {
        low = mid;
        best = candidate;
      } else {
        high = mid;
      }
    }
    return best;
  }

  const selected = await select();
  const compressedBytes = selected.bytes.byteLength;
  const hitTarget = options.mode === 'target-size' ? compressedBytes <= options.targetBytes : null;
  const notes: string[] = [];
  if (hitTarget === false) {
    notes.push(png
      ? 'Lossless PNG exceeds the target. Reduce dimensions or choose WebP or JPEG.'
      : 'Even minimum quality exceeds the target. Reduce dimensions or increase the target size.');
  }
  if (!options.stripMetadata && !encoder) {
    notes.push('Canvas re-encoding does not preserve original metadata.');
  }
  return {
    ...size, ...selected, mimeType: options.format, originalBytes, compressedBytes, hitTarget,
    savingsPercent: Number(((1 - compressedBytes / originalBytes) * 100).toFixed(1)),
    ...(notes.length ? { note: notes.join(' ') } : {}),
  };
}
