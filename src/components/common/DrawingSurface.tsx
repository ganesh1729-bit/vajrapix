import { useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';

export type Point = { x: number; y: number };

export function DrawingSurface({ label, render, commit, disabled }: {
  label: string;
  render: (path: Point[]) => ReactNode;
  commit: (path: Point[]) => void;
  disabled?: boolean;
}) {
  const { previewUrl, dimensions } = useWorkspaceStore();
  const [path, draw] = useState<Point[]>([]);
  const pointer = useRef<number | null>(null);
  if (!previewUrl || !dimensions) return null;
  const { width, height } = dimensions;
  function point(e: PointerEvent<SVGSVGElement>) {
    const box = e.currentTarget.getBoundingClientRect();
    return {
      x: Math.min(width, Math.max(0, (e.clientX - box.left) * width / box.width)),
      y: Math.min(height, Math.max(0, (e.clientY - box.top) * height / box.height)),
    };
  }
  return <svg aria-label={label} viewBox={['0 0', width, height].join(' ')}
    preserveAspectRatio="none" style={{ aspectRatio: width + '/' + height, maxWidth: (55 * width / height) + 'vh' }}
    className="mx-auto block w-full touch-none cursor-crosshair select-none bg-surface-2"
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
    <image href={previewUrl} width={width} height={height} preserveAspectRatio="none" />
    {render(path)}
  </svg>;
}
