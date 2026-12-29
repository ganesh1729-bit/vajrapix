import { Loader2 } from 'lucide-react';
import { ViewportToolbar } from './ViewportToolbar';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import { formatBytes, formatMimeShort } from '../../utils/format';

export function CanvasViewport() {
  const previewUrl = useWorkspaceStore((s) => s.previewUrl);
  const processedUrl = useWorkspaceStore((s) => s.processedUrl);
  const processedMeta = useWorkspaceStore((s) => s.processedMeta);
  const name = useWorkspaceStore((s) => s.name);
  const mimeType = useWorkspaceStore((s) => s.mimeType);
  const sizeBytes = useWorkspaceStore((s) => s.sizeBytes);
  const dimensions = useWorkspaceStore((s) => s.dimensions);
  const isLoading = useWorkspaceStore((s) => s.isLoading);
  const loadingLabel = useWorkspaceStore((s) => s.loadingLabel);
  const stageBackdrop = useWorkspaceStore((s) => s.stageBackdrop);
  const cancel = useWorkspaceStore((s) => s.resetWorker);

  const picker = useRef<HTMLButtonElement>(null);
  const moved = useRef(false);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [compareSplit, setCompareSplit] = useState(50);
  const [splitEnabled, setShowSplit] = useState(false);
  const [peekOriginal, setPeekOriginal] = useState(false);
  const dragRef = useRef<{ active: boolean; startX: number; startY: number; origX: number; origY: number }>({
    active: false,
    startX: 0,
    startY: 0,
    origX: 0,
    origY: 0,
  });

  const comparable = processedMeta?.comparable !== false && (!dimensions || !processedMeta?.width || !processedMeta.height ||
    Math.abs(dimensions.width / dimensions.height - processedMeta.width / processedMeta.height) < 0.01);
  const showSplit = comparable && splitEnabled;
  const width = comparable ? dimensions?.width : processedMeta?.width;
  const height = comparable ? dimensions?.height : processedMeta?.height;
  const fitToStage = useCallback(() => {
    const el = stageRef.current;
    if (!el || !width || !height) {
      setZoom(1);
      setPan({ x: 0, y: 0 });
      return;
    }
    setZoom(Math.min(el.getBoundingClientRect().width / width, el.getBoundingClientRect().height / height, 8));
    setPan({ x: 0, y: 0 });
  }, [width, height]);

  // Auto-fit when a new image finishes decoding
  useEffect(() => {
    fitToStage();
    const observer = new ResizeObserver(fitToStage);
    if (stageRef.current) observer.observe(stageRef.current);
    return () => observer.disconnect();
  }, [previewUrl, fitToStage]);

  // Enable split comparison automatically when a processed output first arrives
  useEffect(() => {
    if (processedUrl && comparable) {
      setShowSplit(true);
      setCompareSplit(50);
    } else {
      setShowSplit(false);
    }
  }, [Boolean(processedUrl), comparable]);

  // Keyboard shortcuts: '0' = Fit, hold Space = peek original
  useEffect(() => {
    const isTyping = (target: EventTarget | null) => {
      const el = target as HTMLElement | null;
      return Boolean(
        el && (el.closest('button,select,summary,[role=button]') || el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)
      );
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || isTyping(e.target)) return;
      if (e.key === '0') {
        fitToStage();
      } else if (e.code === 'Space' && processedUrl) {
        e.preventDefault();
        setPeekOriginal(true);
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        setPeekOriginal(false);
      }
    };

    const release = () => setPeekOriginal(false);
    window.addEventListener('blur', release);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('blur', release);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [fitToStage, processedUrl]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || (e.target as Element).closest('button')) return;
    e.currentTarget.focus({ preventScroll: true });
    moved.current = false;
    dragRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      origX: pan.x,
      origY: pan.y,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current.active) return;
    if (!moved.current && Math.hypot(e.clientX - dragRef.current.startX, e.clientY - dragRef.current.startY) < 4) return;
    moved.current = true;
    const stage = e.currentTarget;
    const limitX = Math.max(0, ((width ?? 0) * zoom - stage.clientWidth) / 2);
    const limitY = Math.max(0, ((height ?? 0) * zoom - stage.clientHeight) / 2);
    setPan({
      x: Math.min(limitX, Math.max(-limitX, dragRef.current.origX + e.clientX - dragRef.current.startX)),
      y: Math.min(limitY, Math.max(-limitY, dragRef.current.origY + e.clientY - dragRef.current.startY)),
    });
  };

  const handlePointerUp = () => {
    dragRef.current.active = false;
  };

  const stageBgClass =
    stageBackdrop === 'paper'
      ? 'bg-surface-paper-stage'
      : stageBackdrop === 'checker'
        ? 'stage-checkerboard'
        : 'bg-surface-canvas';

  const displayProcessed = Boolean(processedUrl) && !peekOriginal;
  const activeUrl = displayProcessed ? processedUrl : previewUrl;

  return (
    <div className="flex flex-col rounded-panel border border-border-ink bg-surface-1 overflow-hidden">
      <ViewportToolbar picker={picker}
        canCompare={Boolean(processedUrl) && comparable}
        showSplit={showSplit} setShowSplit={setShowSplit}
        compareSplit={compareSplit} setCompareSplit={setCompareSplit}
        zoom={zoom} setZoom={next => { setPan({ x: 0, y: 0 }); setZoom(next); }} fitToStage={fitToStage}
        resetPan={() => setPan({ x: 0, y: 0 })}
      />
      {/* Optical Stage */}
      <div
        ref={stageRef}
        style={{ '--ratio': (width || 1) / (height || 1), '--native': (width || 1) * 8 + 'px' } as React.CSSProperties}
        onClick={e => {
          if (!moved.current && !(e.target as Element).closest('button')) picker.current?.click();
        }}
        onKeyDown={e => {
          if (e.target === e.currentTarget && e.key === 'Enter') picker.current?.click();
        }}
        tabIndex={0}
        aria-label="Image preview. Click to change image, drag to pan, press 0 to fit, or hold Space to see the original."
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        className={`photo-stage relative flex items-center justify-center overflow-hidden select-none cursor-pointer active:cursor-grabbing ${stageBgClass}`}
      >
        {activeUrl && (
          <div
            style={{
              transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
              transformOrigin: 'center center',
            }}
            className="relative shrink-0 inline-block will-change-transform motion-safe:transition-transform motion-safe:duration-100"
          >
            {/* Base image (Original when split active, otherwise activeUrl) */}
            <img
              src={showSplit && processedUrl ? previewUrl ?? activeUrl : activeUrl}
              alt={name || 'Loaded image preview'}
              draggable={false}
              style={{
                width, height, objectFit: 'contain',
                clipPath: showSplit && displayProcessed ? 'inset(0 ' + (100 - compareSplit) + '% 0 0)' : undefined,
              }}
              className="block max-w-none pointer-events-none"
            />

            {/* Clipped Processed Overlay for Before/After Split Curtain */}
            {showSplit && processedUrl && !peekOriginal && (
              <>
                <img
                  src={processedUrl}
                  alt={processedMeta?.label || 'Processed output'}
                  draggable={false}
                  style={{ clipPath: `inset(0 0 0 ${compareSplit}%)` }}
                  className="absolute inset-0 h-full w-full max-w-none pointer-events-none"
                />
                <div
                  style={{ left: `${compareSplit}%` }}
                  className="pointer-events-none absolute top-0 bottom-0 w-0.5 bg-accent"
                />
              </>
            )}
          </div>
        )}

      </div>

      {/* Bottom Telemetry Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border-ink bg-surface-1 px-4 py-2 text-[11px] text-ink-secondary">
        {/* Active View Label */}
        {processedUrl && !isLoading && (
          <div className="inline-flex items-center gap-1.5 rounded-control border border-border-ink bg-surface-1 pl-2.5 pr-1.5 py-0.5 text-[11px] font-semibold text-ink-primary">
            <span className="pointer-events-none">
              {peekOriginal
                ? 'Original (Peek)'
                : showSplit
                  ? `Original | ${processedMeta?.label || 'Processed'}`
                  : processedMeta?.label || 'Processed'}
            </span>

          </div>
        )}

        {/* Loading Pill */}
        {isLoading && (
          <div className="inline-flex items-center gap-2 rounded-control text-xs font-semibold text-ink-primary">
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            <span>{loadingLabel || 'Processing…'}</span>
            <button className="p-2 underline" onClick={cancel}>Cancel</button>
          </div>
        )}
        <span className="truncate max-w-[260px] font-medium text-ink-primary" title={name}>
          {name}
        </span>
        <div className="flex flex-wrap items-center gap-3 tabular-mono">
          {dimensions && (
            <span>
              {processedMeta?.width ?? dimensions.width} × {processedMeta?.height ?? dimensions.height} px
            </span>
          )}
          <span>{formatBytes(sizeBytes)}</span>
          {processedMeta?.sizeBytes && <span>→ {formatBytes(processedMeta.sizeBytes)}</span>}
          <span className="rounded-control border border-border-subtle bg-surface-2 px-2 py-0.5 font-semibold text-ink-primary">
            {formatMimeShort(processedMeta?.mimeType ?? mimeType)}
          </span>
          {processedMeta?.durationMs !== undefined && (
            <span className="text-accent font-semibold">
              {processedMeta.durationMs} ms
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
