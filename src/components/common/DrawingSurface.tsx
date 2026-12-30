import { createPortal } from 'react-dom';
import { StageOverlay } from './stageOverlay';
import { useContext, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';

export type Point = { x: number; y: number };

export function DrawingSurface({ label, render, commit, disabled }: {
  label: string;
  render: (path: Point[]) => ReactNode;
  commit: (path: Point[]) => void;
  disabled?: boolean;
}) {
  const host = useContext(StageOverlay);
  const dimensions = useWorkspaceStore(s => s.dimensions);
  const [panning, setPanning] = useState(false);
  const [path, draw] = useState<Point[]>([]);
  const pointer = useRef<number | null>(null);
  if (!host || !dimensions) return null;
  const { width, height } = dimensions;
  function point(e: PointerEvent<SVGSVGElement>) {
    const box = e.currentTarget.getBoundingClientRect();
    return {
      x: Math.min(width, Math.max(0, (e.clientX - box.left) * width / box.width)),
      y: Math.min(height, Math.max(0, (e.clientY - box.top) * height / box.height)),
    };
  }
  const surface = <svg data-drawing-surface="" aria-label={label} viewBox={['0 0', width, height].join(' ')}
    preserveAspectRatio="none"
    className="absolute inset-0 size-full touch-none cursor-crosshair select-none"
    style={{ pointerEvents: panning ? 'none' : 'auto' }}
    onPointerDown={e => {
      if (disabled || pointer.current !== null || e.button !== 0) return;
      pointer.current = e.pointerId;
      e.currentTarget.setPointerCapture(e.pointerId);
      draw([point(e)]);
    }}
    onPointerMove={e => {
      if (pointer.current === e.pointerId) {
        const next = point(e);
        draw(prev => [...prev, next]);
      }
    }}
    onPointerUp={e => {
      if (pointer.current !== e.pointerId) return;
      pointer.current = null;
      if (!disabled && path.length) commit([...path, point(e)]);
      draw([]);
    }}
    onLostPointerCapture={e => {
      if (pointer.current === e.pointerId) { pointer.current = null; draw([]); }
    }}>
    {render(path)}
  </svg>;
  return <>
    {createPortal(surface, host)}
    <button type="button" aria-pressed={panning} disabled={disabled}
      className="rounded-control border border-border-ink px-3 py-2 text-xs font-semibold aria-pressed:bg-accent aria-pressed:text-accent-ink"
      onClick={() => setPanning(!panning)}>
      {panning ? 'Pan active · Resume drawing' : 'Pan zoomed image'}
    </button>
  </>;
}
