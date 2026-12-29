import { omitGeneratedProfiles } from './generatedProfiles';
import type {
  ExportFormat,
  ImageDimensions,
  RawPixelBuffer,
  ResizeOptions,
  SanitizeOptions,
  SanitizeResult,
} from '../../types/image';

function assertOffscreenCanvas(): void {
  if (typeof OffscreenCanvas === 'undefined' || typeof createImageBitmap === 'undefined') {
    throw new Error(
      'OffscreenCanvas / createImageBitmap is unavailable in this environment. Run inside a modern browser or Web Worker.'
    );
  }
}

export function checkEncodedType(blob: Blob, expected: ExportFormat): void {
  if (blob.type !== expected || blob.size === 0) {
    throw new Error(`This browser could not encode ${expected}. Choose another format.`);
  }
}

export function computeTargetDimensions(
  srcWidth: number,
  srcHeight: number,
  resize?: ResizeOptions
): ImageDimensions {
  if (!Number.isFinite(srcWidth) || !Number.isFinite(srcHeight) || srcWidth <= 0 || srcHeight <= 0) {
    throw new Error('Source image dimensions must be positive numbers.');
  }

  for (const dimension of [resize?.maxWidth, resize?.maxHeight]) {
    if (dimension !== undefined && (!Number.isSafeInteger(dimension) || dimension < 1)) {
      throw new Error('Resize limits must be positive whole pixels.');
    }
  }

  const cleanSrcW = Math.max(1, Math.round(srcWidth));
  const cleanSrcH = Math.max(1, Math.round(srcHeight));

  if (!resize || (!resize.maxWidth && !resize.maxHeight)) {
    return { width: cleanSrcW, height: cleanSrcH };
  }

  const maxW = resize.maxWidth !== undefined ? Math.max(1, resize.maxWidth) : cleanSrcW;
  const maxH = resize.maxHeight !== undefined ? Math.max(1, resize.maxHeight) : cleanSrcH;
  const maintain = resize.maintainAspectRatio !== false;

  if (!maintain) {
    return {
      width: Math.max(1, Math.round(Math.min(cleanSrcW, maxW))),
      height: Math.max(1, Math.round(Math.min(cleanSrcH, maxH))),
    };
  }

  const scale = Math.min(1, maxW / cleanSrcW, maxH / cleanSrcH);
  return {
    width: Math.max(1, Math.round(cleanSrcW * scale)),
    height: Math.max(1, Math.round(cleanSrcH * scale)),
  };
}

/**
 * Decodes any browser-supported image binary into raw RGBA pixels.
 */
export async function decodeImageToRawPixels(
  input: ArrayBuffer | Uint8Array
): Promise<RawPixelBuffer> {
  assertOffscreenCanvas();

  const bytes = input instanceof Uint8Array ? input.slice() : new Uint8Array(input);
  const blob = new Blob([bytes]);
  const bitmap = await createImageBitmap(blob, {
    colorSpaceConversion: 'none',
    premultiplyAlpha: 'none',
  });

  try {
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('Failed to initialize 2D OffscreenCanvas context.');

    ctx.drawImage(bitmap, 0, 0);
    const imageData = ctx.getImageData(0, 0, bitmap.width, bitmap.height);

    return {
      data: imageData.data,
      width: imageData.width,
      height: imageData.height,
    };
  } finally {
    bitmap.close();
  }
}

/**
 * Encodes a raw RGBA pixel buffer into a clean PNG, JPEG, or WebP ArrayBuffer.
 */
export async function encodeRawPixelsToBuffer(
  pixels: RawPixelBuffer,
  format: ExportFormat,
  quality = 0.92,
  backgroundColor = '#ffffff'
): Promise<ArrayBuffer> {
  assertOffscreenCanvas();

  const canvas = new OffscreenCanvas(pixels.width, pixels.height);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Failed to initialize 2D OffscreenCanvas context.');

  const imageData = new ImageData(
    new Uint8ClampedArray(pixels.data),
    pixels.width,
    pixels.height
  );

  if (format === 'image/jpeg') {
    // Composite over solid background so transparent pixels do not turn black
    const tempCanvas = new OffscreenCanvas(pixels.width, pixels.height);
    const tempCtx = tempCanvas.getContext('2d');
    if (!tempCtx) throw new Error('Failed to initialize temporary canvas context.');
    tempCtx.putImageData(imageData, 0, 0);

    ctx.fillStyle = backgroundColor;
    ctx.fillRect(0, 0, pixels.width, pixels.height);
    ctx.drawImage(tempCanvas, 0, 0);
  } else {
    ctx.putImageData(imageData, 0, 0);
  }

  const clampedQuality = Math.min(1, Math.max(0.05, quality));
  const outBlob = await canvas.convertToBlob({
    type: format,
    quality: format === 'image/png' ? undefined : clampedQuality,
  });

  checkEncodedType(outBlob, format);
  return outBlob.arrayBuffer();
}

/**
 * Strips 100% of binary metadata (EXIF, XMP, IPTC, ICC, text chunks, leaked thumbnails)
 * by decoding to raw RGBA bitmaps and re-encoding onto a fresh OffscreenCanvas.
 */
export async function stripMetadataAndExport(
  input: ArrayBuffer | Uint8Array,
  options: SanitizeOptions
): Promise<SanitizeResult> {
  assertOffscreenCanvas();

  const bytes = input instanceof Uint8Array ? input.slice() : new Uint8Array(input);
  const originalBytes = bytes.byteLength;
  const blob = new Blob([bytes]);

  // Let browser honor EXIF orientation automatically when rendering clean pixels
  const bitmap = await createImageBitmap(blob);

  try {
    const target = computeTargetDimensions(bitmap.width, bitmap.height, options.resize);
    const canvas = new OffscreenCanvas(target.width, target.height);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Failed to initialize 2D OffscreenCanvas context.');

    if (options.format === 'image/jpeg') {
      ctx.fillStyle = options.backgroundColor ?? '#ffffff';
      ctx.fillRect(0, 0, target.width, target.height);
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bitmap, 0, 0, target.width, target.height);

    const quality =
      options.format === 'image/png'
        ? undefined
        : Math.min(1, Math.max(0.05, options.quality ?? 0.92));

    const outBlob = await canvas.convertToBlob({
      type: options.format,
      quality,
    });
    checkEncodedType(outBlob, options.format);
    const outBuffer = omitGeneratedProfiles(await outBlob.arrayBuffer(), options.format);
    const outputBytes = outBuffer.byteLength;
    const savingsPercent =
      originalBytes > 0
        ? Number((((originalBytes - outputBytes) / originalBytes) * 100).toFixed(1))
        : 0;

    return {
      buffer: outBuffer,
      mimeType: options.format,
      width: target.width,
      height: target.height,
      originalBytes,
      outputBytes,
      savingsPercent,
    };
  } finally {
    bitmap.close();
  }
}
