import { useLanguage } from '../../i18n';
import { useLayoutEffect, useRef, type RefObject } from 'react';
import type { Box } from '../../core/forensics/anomalyHotspots';
import { lensDiameter, moveLens } from '../../components/common/loupe';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';

interface Props {
  stage: RefObject<HTMLDivElement | null>;
  photo: RefObject<HTMLImageElement | null>;
  output: RefObject<HTMLImageElement | null>;
  power: number;
  split: number;
  opacity: number;
  preview?: {target?: Box};
}

export interface LensControls {
  track: (x: number, y: number) => void;
  toggle: (x: number, y: number) => void;
  nudge: (key: string) => boolean;
}

const clamp = (x: number, limit: number) => Math.max(0, Math.min(x, limit));
const arrows: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1],
};

// Return the actual painted area, including letterboxing during FFT comparison.
function bounds(image: HTMLImageElement) {
  const rect = image.getBoundingClientRect();
  if (image.style.objectFit === 'fill') return rect;
  const scale = Math.min(rect.width / image.naturalWidth, rect.height / image.naturalHeight);
  const width = image.naturalWidth * scale, height = image.naturalHeight * scale;
  return { left: rect.left + (rect.width - width) / 2, top: rect.top + (rect.height - height) / 2, width, height };
}

export function ForensicLoupe({ controls, ...props }: Props & { controls: RefObject<LensControls | null> }) {
  const { t } = useLanguage();
  const lens = useRef<HTMLCanvasElement>(null);
  const hud = useRef<HTMLButtonElement>(null);
  const diameterPreference = useWorkspaceStore(s => s.loupeSize);
  const latest = useRef({ ...props, diameterPreference });
  const redraw = useRef<() => void>(() => {});
  const point = useRef({ u: .5, v: .5, locked: false });
  const { stage, photo, output, preview } = props;

  useLayoutEffect(() => {
    latest.current = { ...props, diameterPreference };
    redraw.current();
  });

  useLayoutEffect(() => {
    const canvas = lens.current, node = stage.current, readout = hud.current;
    const ctx = canvas?.getContext('2d', { willReadFrequently: true });
    if (!canvas || !node || !ctx || !readout) return;
    const cursor = point.current;
    moveLens(cursor, 'preview', preview?.target);
    if (preview?.target) node.focus({ preventScroll: true });
    let pending: { x: number; y: number } | undefined;
    let frame = 0;
    const source = () => {
      const { opacity, split } = latest.current;
      return output.current && opacity && (split === 100 || cursor.u * 100 < split)
        ? output.current : photo.current;
    };

    function paint() {
      frame = 0;
      const { power } = latest.current;
      const stageBox = node!.getBoundingClientRect();
      const active = latest.current.opacity ? output.current ?? photo.current : photo.current;
      if (!active?.naturalWidth) { canvas!.hidden = true; return; }
      const rect = bounds(active);
      if (!rect.width || !rect.height) return;
      if (pending) {
        cursor.u = clamp((pending.x - rect.left) / rect.width, 1);
        cursor.v = clamp((pending.y - rect.top) / rect.height, 1);
        pending = undefined;
      }
      const image = source();
      if (!image?.naturalWidth) { canvas!.hidden = true; return; }
      const w = image.naturalWidth, h = image.naturalHeight;
      const x = clamp(Math.floor(cursor.u * w), w - 1);
      const y = clamp(Math.floor(cursor.v * h), h - 1);
      const cx = rect.left - stageBox.left + cursor.u * rect.width;
      const cy = rect.top - stageBox.top + cursor.v * rect.height;
      canvas!.hidden = cx < 0 || cy < 0 || cx > stageBox.width || cy > stageBox.height;
      const diameter = lensDiameter(latest.current.diameterPreference, stageBox.width, stageBox.height);
      if (diameter < 1) { canvas!.hidden = true; return; }
      const left = clamp(cx - diameter / 2, stageBox.width - diameter);
      const top = clamp(cy - diameter / 2, stageBox.height - diameter);
      if (canvas!.width !== diameter) canvas!.width = canvas!.height = diameter;
      canvas!.style.transform = 'translate3d(' + left + 'px,' + top + 'px,0)';

      // Only copy the visible native crop. No full-photo canvas allocation or CSS resampling.
      const size = canvas!.width, mid = size / 2, extent = size / power;
      ctx!.imageSmoothingEnabled = false;
      ctx!.clearRect(0, 0, size, size);
      ctx!.drawImage(image, x + .5 - extent / 2, y + .5 - extent / 2, extent, extent, 0, 0, size, size);
      const [r = 0, g = 0, b = 0] = ctx!.getImageData(Math.floor(mid), Math.floor(mid), 1, 1).data;
      const luma = Math.round(.299 * r + .587 * g + .114 * b);
      ctx!.strokeStyle = '#000b';
      ctx!.lineWidth = 3;
      ctx!.strokeRect(mid - power / 2, mid - power / 2, power, power);
      ctx!.strokeStyle = '#fff';
      ctx!.lineWidth = 1;
      ctx!.strokeRect(mid - power / 2, mid - power / 2, power, power);
      const label = image === photo.current ? t('Original') : t('Forensic Layer');
      readout!.disabled = !cursor.locked;
      readout!.textContent = (cursor.locked ? t('Locked') : t('Live')) + ' · ' + label + ' (' + x + ', ' + y +
        ')  RGB ' + [r, g, b].join(',') + ' · Y ' + luma;
    }
    const schedule = () => { if (!frame) frame = requestAnimationFrame(paint); };
    const unlock = () => {
      moveLens(cursor, 'unlock');
      schedule();
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && cursor.locked) unlock();
    };
    window.addEventListener('keydown', escape);
    readout.addEventListener('click', unlock);
    redraw.current = schedule;
    controls.current = {
      track(x, y) {
        if (cursor.locked) return;
        pending = { x, y };
        schedule();
      },
      toggle(x, y) {
        moveLens(cursor, 'toggle');
        pending = { x, y };
        schedule();
      },
      nudge(key) {
        const dir = arrows[key], image = source();
        if (!dir || !image?.naturalWidth) return false;
        const w = image.naturalWidth, h = image.naturalHeight;
        pending = undefined;
        cursor.u = (clamp(Math.min(w - 1, Math.floor(cursor.u * w)) + dir[0], w - 1) + .5) / w;
        cursor.v = (clamp(Math.min(h - 1, Math.floor(cursor.v * h)) + dir[1], h - 1) + .5) / h;
        schedule();
        return true;
      },
    };
    const observer = new ResizeObserver(schedule);
    observer.observe(node);
    node.addEventListener('load', schedule, true);
    schedule();
    return () => {
      observer.disconnect();
      window.removeEventListener('keydown', escape);
      readout.removeEventListener('click', unlock);
      node.removeEventListener('load', schedule, true);
      cancelAnimationFrame(frame);
      controls.current = null;
      redraw.current = () => {};
    };
  }, [controls, stage, photo, output, preview, t]);

  return <>
    <canvas ref={lens} width={136} height={136} aria-hidden="true"
      className="pointer-events-none absolute left-0 top-0 z-10 max-w-none rounded-full bg-surface-canvas shadow-xl ring-2 ring-white/80 outline outline-4 outline-black/45"
      style={{ imageRendering: 'pixelated', willChange: 'transform' }} />
    <button type="button" ref={hud} title={t('Unlock loupe (Esc)')}
      className="disabled:pointer-events-none enabled:cursor-pointer absolute bottom-2 left-1/2 z-20 w-[min(100%,24rem)] -translate-x-1/2 rounded-full bg-black/85 px-1 py-1 text-center font-mono text-[10px] text-white tabular-nums sm:text-[11px]" />
  </>;
}
