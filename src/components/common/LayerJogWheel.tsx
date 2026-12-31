import { useEffect, useRef } from 'react';

export function scrubIndex(start: number, deltaY: number, count: number) {
  return Math.max(0, Math.min(count - 1, start + Math.round(deltaY / 22)));
}

interface Props { count: number; index: number; select: (index: number) => void }

export function LayerJogWheel({ count, index, select }: Props) {
  const roller = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: number; y: number; start: number } | null>(null);
  const last = useRef(-Infinity);

  useEffect(() => {
    const node = roller.current!;
    function wheel(e: WheelEvent) {
      if (e.ctrlKey || e.metaKey || !e.deltaY || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
      e.preventDefault();
      e.stopPropagation();
      if (e.timeStamp - last.current < 85) return;
      last.current = e.timeStamp;
      select(scrubIndex(index, Math.sign(e.deltaY) * 22, count));
    }
    node.addEventListener('wheel', wheel, { passive: false });
    return () => node.removeEventListener('wheel', wheel);
  }, [index, count, select]);

  return <div ref={roller} role="slider" aria-label="Image layer" aria-orientation="vertical"
    aria-valuenow={index + 1} aria-valuemin={1} aria-valuemax={count} tabIndex={0}
    className="jog-wheel touch-none select-none"
    onKeyDown={e => {
      const keys: Record<string, number> = { ArrowUp: index - 1, ArrowDown: index + 1,
        ArrowLeft: index - 1, ArrowRight: index + 1, Home: 0, End: count - 1 };
      const next = keys[e.key];
      if (next === undefined) return;
      e.preventDefault();
      select(Math.max(0, Math.min(count - 1, next)));
    }}
    onPointerDown={e => {
      if (e.button || !e.isPrimary || drag.current) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      drag.current = { id: e.pointerId, y: e.clientY, start: index };
    }}
    onPointerMove={e => {
      const d = drag.current;
      if (d?.id !== e.pointerId) return;
      const delta = e.clientY - d.y;
      e.currentTarget.style.setProperty('--roll', d.start * 9 + delta * 9 / 22 + 'px');
      const next = scrubIndex(d.start, delta, count);
      if (next !== index) select(next);
    }}
    onLostPointerCapture={e => {
      if (drag.current?.id !== e.pointerId) return;
      drag.current = null;
      e.currentTarget.style.removeProperty('--roll');
    }}>
    <div className="knurl" style={{ '--step': index * 9 + 'px' } as React.CSSProperties} />
    <span className="block rounded-full bg-surface-1 text-center font-mono text-[11px]">{index + 1} / {count}</span>
  </div>;
}
