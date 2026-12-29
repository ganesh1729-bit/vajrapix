import { Loader2 } from 'lucide-react';
import { MIN_ZOOM, ViewportToolbar } from './ViewportToolbar';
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
    const pad = 40;
    const availW = Math.max(100, el.clientWidth - pad);
    const availH = Math.max(100, el.clientHeight - pad);
    const scale = Math.min(availW / width, availH / height, 1);
    setZoom(Math.max(MIN_ZOOM, Number(scale.toFixed(3))));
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
    setPan({
      x: dragRef.current.origX + (e.clientX - dragRef.current.startX),
      y: dragRef.current.origY + (e.clientY - dragRef.current.startY),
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
    <div className="flex h-full min-h-[420px] flex-col rounded-panel border border-border-ink bg-surface-1 overflow-hidden">
      <ViewportToolbar
        canCompare={Boolean(processedUrl) && comparable}
        showSplit={showSplit} setShowSplit={setShowSplit}
        compareSplit={compareSplit} setCompareSplit={setCompareSplit}
        zoom={zoom} setZoom={setZoom} fitToStage={fitToStage}
        resetPan={() => setPan({ x: 0, y: 0 })}
      />
      {/* Optical Stage */}
      <div
        ref={stageRef}
        tabIndex={0}
        aria-label="Image preview. Drag to pan, press 0 to fit, or hold Space to see the original."
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        className={`relative flex flex-1 min-h-0 items-center justify-center overflow-hidden select-none cursor-grab active:cursor-grabbing ${stageBgClass}`}
      >
        {activeUrl && (
          <div
            style={{
              transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
              transformOrigin: 'center center',
            }}
            className="relative shrink-0 inline-block will-change-transform"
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

        {/* Active View Label */}
        {processedUrl && (
          <div className="absolute top-3 left-3 inline-flex items-center gap-1.5 rounded-control border border-border-ink bg-surface-1 pl-2.5 pr-1.5 py-0.5 text-[11px] font-semibold text-ink-primary">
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
          <div className="absolute top-3 right-3 inline-flex items-center gap-2 rounded-control border border-border-ink bg-accent px-3 py-1 text-xs font-semibold text-accent-ink">
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            <span>{loadingLabel || 'Processing…'}</span>
            <button className="p-2 underline" onClick={cancel}>Cancel</button>
          </div>
        )}
      </div>

      {/* Bottom Telemetry Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border-ink bg-surface-1 px-4 py-2 text-[11px] text-ink-secondary">
        <span className="truncate max-w-[260px] font-medium text-ink-primary" title={name}>
          {name}
        </span>
        <div className="flex flex-wrap items-center gap-3 tabular-mono">
          {dimensions && (
            <span>
              {dimensions.width} × {dimensions.height} px
            </span>
          )}
          <span>{formatBytes(sizeBytes)}</span>
          <span className="rounded-control border border-border-subtle bg-surface-2 px-2 py-0.5 font-semibold text-ink-primary">
            {formatMimeShort(mimeType)}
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
