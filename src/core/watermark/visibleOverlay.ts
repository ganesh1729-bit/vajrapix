import type { RawPixelBuffer } from '../../types/image';
import type { VisibleWatermarkOpts } from '../../types/watermark';

/**
 * Renders a crisp visible watermark (tiled or anchored) onto a pixel buffer
 * using OffscreenCanvas, keeping UI layout math clean and deterministic.
 */
export function applyVisibleWatermark(
  src: RawPixelBuffer,
  opts: VisibleWatermarkOpts
): RawPixelBuffer {
  if (typeof OffscreenCanvas === 'undefined') {
    throw new Error('OffscreenCanvas is required for visible watermark rendering.');
  }

  const text = opts.text.trim();
  if (!text) {
    return {
      data: new Uint8ClampedArray(src.data),
      width: src.width,
      height: src.height,
    };
  }

  const { width, height } = src;
  const canvas = new OffscreenCanvas(width, height);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    throw new Error('Failed to acquire 2D OffscreenCanvas context.');
  }

  const baseImg = new ImageData(new Uint8ClampedArray(src.data), width, height);
  ctx.putImageData(baseImg, 0, 0);

  const fontSize = Math.max(8, Math.min(400, opts.fontSize));
  const fontFamily = opts.fontFamily ?? 'Inter, system-ui, sans-serif';
  const opacity = Math.max(0.02, Math.min(1, opts.opacity));
  const rad = (opts.angleDeg * Math.PI) / 180;

  ctx.save();
  ctx.globalAlpha = opacity;
  ctx.fillStyle = opts.color;
  ctx.font = `600 ${fontSize}px ${fontFamily}`;
  ctx.textBaseline = 'middle';

  const metrics = ctx.measureText(text);
  const textW = Math.max(fontSize, metrics.width);

  if (opts.position === 'tiled') {
    const gapX = Math.max(24, opts.tileGapX ?? Math.round(textW * 0.65));
    const gapY = Math.max(24, opts.tileGapY ?? Math.round(fontSize * 3.2));
    const stepX = textW + gapX;
    const stepY = fontSize + gapY;

    // Expand grid across the full bounding diagonal so rotated corners never stay blank
    const diag = Math.ceil(Math.hypot(width, height));
    ctx.translate(width / 2, height / 2);
    ctx.rotate(rad);
    ctx.textAlign = 'center';

    let row = 0;
    for (let y = -diag; y <= diag; y += stepY) {
      const stagger = row % 2 === 0 ? 0 : stepX / 2;
      for (let x = -diag; x <= diag; x += stepX) {
        ctx.fillText(text, x + stagger, y);
      }
      row++;
    }
  } else {
    const pad = Math.max(16, Math.round(Math.min(width, height) * 0.04));
    let x = width / 2;
    let y = height / 2;
    ctx.textAlign = 'center';

    switch (opts.position) {
      case 'top-left':
        x = pad + textW / 2;
        y = pad + fontSize / 2;
        break;
      case 'top-right':
        x = width - pad - textW / 2;
        y = pad + fontSize / 2;
        break;
      case 'bottom-left':
        x = pad + textW / 2;
        y = height - pad - fontSize / 2;
        break;
      case 'bottom-right':
        x = width - pad - textW / 2;
        y = height - pad - fontSize / 2;
        break;
      case 'center':
      default:
        x = width / 2;
        y = height / 2;
        break;
    }

    ctx.translate(x, y);
    ctx.rotate(rad);
    ctx.fillText(text, 0, 0);
  }

  ctx.restore();

  const outData = ctx.getImageData(0, 0, width, height);
  return { data: outData.data, width, height };
}
