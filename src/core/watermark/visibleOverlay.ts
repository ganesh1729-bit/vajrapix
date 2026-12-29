import type { RawPixelBuffer } from '../../types/image';
import type { VisibleWatermarkOpts, VisibleWatermarkPosition } from '../../types/watermark';

export function fitAnchor(width: number, height: number, w: number, h: number,
  radians: number, position: VisibleWatermarkPosition, margin: number) {
  const cos = Math.abs(Math.cos(radians));
  const sin = Math.abs(Math.sin(radians));
  const boxW = cos * w + sin * h;
  const boxH = sin * w + cos * h;
  const pad = Math.max(0, Math.min(margin, (Math.min(width, height) - 1) / 2));
  const scale = Math.min(1, (width - 2 * pad) / boxW, (height - 2 * pad) / boxH);
  const dx = pad + boxW * scale / 2;
  const dy = pad + boxH * scale / 2;
  return {
    x: position.includes('left') ? dx : position.includes('right') ? width - dx : width / 2,
    y: position.includes('top') ? dy : position.includes('bottom') ? height - dy : height / 2,
    scale,
  };
}

function canvasFromPixels({ width, height, data }: RawPixelBuffer) {
  const canvas = new OffscreenCanvas(width, height);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('This browser could not create a watermark canvas.');
  ctx.putImageData(new ImageData(new Uint8ClampedArray(data), width, height), 0, 0);
  return ctx;
}

function contrastingInk(color: string) {
  const rgb = Number.parseInt(color.slice(1), 16);
  const brightness = 299 * (rgb >> 16) + 587 * ((rgb >> 8) & 255) + 114 * (rgb & 255);
  return brightness > 140000 ? 'black' : 'white';
}

export function applyVisibleWatermark(src: RawPixelBuffer, opts: VisibleWatermarkOpts): RawPixelBuffer {
  const { width, height } = src;
  const ctx = canvasFromPixels(src);
  const logo = opts.logo && canvasFromPixels(opts.logo).canvas;
  const size = Math.max(8, Math.min(400, opts.fontSize));
  const text = opts.text.trim();
  const rad = opts.angleDeg * Math.PI / 180;
  ctx.globalAlpha = Math.max(0.05, Math.min(1, opts.opacity));
  ctx.fillStyle = opts.color;
  ctx.font = `${opts.fontWeight ?? 600} ${size}px ${opts.fontFamily ?? 'sans-serif'}`;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = contrastingInk(opts.color);
  ctx.lineWidth = Math.max(1, size / 10);

  const metrics = ctx.measureText(text);
  const outline = opts.outline ? ctx.lineWidth : 0;
  const w = logo ? width * (opts.scale ?? 0.2) :
    Math.max(1, metrics.actualBoundingBoxLeft + metrics.actualBoundingBoxRight) + outline;
  const h = logo ? w * logo.height / logo.width :
    Math.max(1, metrics.actualBoundingBoxAscent + metrics.actualBoundingBoxDescent) + outline;
  const draw = (x: number, y: number) => {
    if (logo) {
      ctx.drawImage(logo, x - w / 2, y - h / 2, w, h);
    } else {
      const left = x + (metrics.actualBoundingBoxLeft - metrics.actualBoundingBoxRight) / 2;
      const baseline = y + (metrics.actualBoundingBoxAscent - metrics.actualBoundingBoxDescent) / 2;
      if (opts.outline) ctx.strokeText(text, left, baseline);
      ctx.fillText(text, left, baseline);
    }
  };

  if (opts.position === 'tiled') {
    ctx.translate(width / 2, height / 2);
    ctx.rotate(rad);
    const stepX = w + Math.max(0, opts.tileGapX ?? 64);
    const stepY = h + Math.max(0, opts.tileGapY ?? 64);
    const cos = Math.abs(Math.cos(rad));
    const sin = Math.abs(Math.sin(rad));
    const cols = Math.ceil((width * cos + height * sin) / (2 * stepX)) + 1;
    const rows = Math.ceil((width * sin + height * cos) / (2 * stepY));
    if ((2 * cols + 1) * (2 * rows + 1) > 100_000) {
      throw new Error('Too many tiles. Increase the spacing or watermark size.');
    }
    for (let row = -rows; row <= rows; row++) {
      const shift = (opts.stagger ?? true) && row % 2 ? stepX / 2 : 0;
      for (let col = -cols; col <= cols; col++) draw(col * stepX + shift, row * stepY);
    }
  } else {
    const { x, y, scale } = fitAnchor(width, height, w, h, rad, opts.position, opts.margin ?? 16);
    ctx.translate(x, y);
    ctx.rotate(rad);
    ctx.scale(scale, scale);
    draw(0, 0);
  }
  return { data: ctx.getImageData(0, 0, width, height).data, width, height };
}
