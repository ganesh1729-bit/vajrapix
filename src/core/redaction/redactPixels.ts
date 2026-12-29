import type { RawPixelBuffer } from '../../types/image';
import type { RedactionReport, RedactionStroke } from '../../types/v2';

type Visit = (x: number, y: number) => void;

function rasterize({ width, height }: RawPixelBuffer, stroke: RedactionStroke, visit: Visit) {
  if ('rect' in stroke) {
    const { x, y, width: w, height: h } = stroke.rect;
    if (![x, y, w, h].every(Number.isFinite)) throw new RangeError('Invalid rectangle.');
    if (!w || !h) return;
    const right = Math.min(width, Math.ceil(Math.max(x, x + w)));
    const bottom = Math.min(height, Math.ceil(Math.max(y, y + h)));
    const left = Math.max(0, Math.floor(Math.min(x, x + w)));
    for (let row = Math.max(0, Math.floor(Math.min(y, y + h))); row < bottom; row++) {
      for (let col = left; col < right; col++) visit(col, row);
    }
    return;
  }

  const { points, radius } = stroke;
  if (!Number.isFinite(radius) || radius <= 0 ||
      points.some(p => !Number.isFinite(p.x) || !Number.isFinite(p.y))) {
    throw new RangeError('Use finite brush coordinates and a positive radius.');
  }
  for (let i = 0; i < points.length; i++) {
    const a = points[i - 1] ?? points[i]!;
    const b = points[i]!;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const lengthSquared = dx * dx + dy * dy;
    const bottom = Math.min(height - 1, Math.floor(Math.max(a.y, b.y) + radius));
    const top = Math.max(0, Math.ceil(Math.min(a.y, b.y) - radius));
    for (let y = top; y <= bottom; y++) {
      // Restrict long diagonals to the segment portion within one radius of this row.
      const t = dy ? (y - a.y) / dy : 0;
      const span = dy ? radius / Math.abs(dy) : 1;
      const x1 = a.x + dx * Math.max(0, t - span);
      const x2 = a.x + dx * Math.min(1, t + span);
      const left = Math.max(0, Math.ceil(Math.min(x1, x2) - radius));
      const right = Math.min(width - 1, Math.floor(Math.max(x1, x2) + radius));
      for (let x = left; x <= right; x++) {
        const dot = (x - a.x) * dx + (y - a.y) * dy;
        const u = lengthSquared ? Math.max(0, Math.min(1, dot / lengthSquared)) : 0;
        if ((x - a.x - u * dx) ** 2 + (y - a.y - u * dy) ** 2 <= radius ** 2) {
          visit(x, y);
        }
      }
    }
  }
}

function solidColor(color: string) {
  const hex = color.trim().replace(/^#/, '');
  if (!/^(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(hex)) {
    throw new Error('Choose a solid #RGB or #RRGGBB fill color.');
  }
  const rgb = parseInt(hex.length === 3 ? [...hex].map(c => c + c).join('') : hex, 16);
  return [rgb >>> 16, (rgb >>> 8) & 255, rgb & 255, 255];
}

/** Pixelation retains coarse information. Use opaque fills for sensitive text.
 * Apply fills last so overlapping pixelation cannot dilute a blackout. */
export function redactPixels(
  source: RawPixelBuffer,
  strokes: readonly RedactionStroke[],
): { pixels: RawPixelBuffer; report: RedactionReport } {
  const { width, height } = source;
  if (![width, height].every(n => Number.isSafeInteger(n) && n > 0) ||
      source.data.length !== width * height * 4) {
    throw new RangeError('Expected a complete RGBA image with positive dimensions.');
  }
  const data = source.data.slice();
  const covered = new Uint8Array(width * height);
  let redactedPixels = 0;
  let appliedCount = 0;
  function paint(index: number, rgba: number[]) {
    if (!covered[index]) {
      covered[index] = 1;
      redactedPixels++;
    }
    data.set(rgba, index * 4);
  }

  for (const stroke of strokes) {
    if (stroke.tool !== 'pixelate-rect' && stroke.tool !== 'pixelate-brush') continue;
    const size = Number.isFinite(stroke.blockSize) ? Math.max(8, Math.round(stroke.blockSize)) : 20;
    const columns = Math.ceil(width / size);
    const seen = new Uint8Array(columns * Math.ceil(height / size));
    let applied = false;
    rasterize(source, stroke, (x, y) => {
      const col = Math.floor(x / size);
      const row = Math.floor(y / size);
      const id = row * columns + col;
      if (seen[id]) return;
      seen[id] = 1;
      applied = true;
      const left = col * size;
      const top = row * size;
      const right = Math.min(width, left + size);
      const bottom = Math.min(height, top + size);
      const sum = [0, 0, 0, 0];
      for (let j = top; j < bottom; j++) {
        for (let i = left; i < right; i++) {
          const start = (j * width + i) * 4;
          for (let c = 0; c < 4; c++) sum[c] = sum[c]! + data[start + c]!;
        }
      }
      const count = (right - left) * (bottom - top);
      const avg = sum.map(value => Math.round(value / count));
      for (let j = top; j < bottom; j++) {
        for (let i = left; i < right; i++) paint(j * width + i, avg);
      }
    });
    if (applied) appliedCount++;
  }
  for (const stroke of strokes) {
    if (!('fillColor' in stroke)) continue;
    const color = solidColor(stroke.fillColor);
    let applied = false;
    rasterize(source, stroke, (x, y) => {
      applied = true;
      paint(y * width + x, color);
    });
    if (applied) appliedCount++;
  }
  return {
    pixels: { width, height, data },
    report: {
      appliedCount, redactedPixels, coveragePercent: 100 * redactedPixels / (width * height),
      irreversible: true,
    },
  };
}
