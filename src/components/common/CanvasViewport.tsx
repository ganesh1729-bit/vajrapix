import {
  Columns2,
  Grid,
  Loader2,
  Maximize2,
  Minus,
  Moon,
  Plus,
  Square,
  Sun,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useWorkspaceStore, type StageBackdrop } from '../../store/useWorkspaceStore';
import { formatBytes, formatMimeShort } from '../../utils/format';

const MIN_ZOOM = 0.25;
const MAX_ZOOM = 8;

const BACKDROP_OPTIONS: ReadonlyArray<{
  id: StageBackdrop;
  label: string;
  Icon: typeof Moon;
}> = [
  { id: 'dark', label: 'Dark Matte', Icon: Moon },
  { id: 'paper', label: 'Paper Light', Icon: Sun },
  { id: 'checker', label: 'Checkerboard', Icon: Grid },
];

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
  const setStageBackdrop = useWorkspaceStore((s) => s.setStageBackdrop);
  const clearProcessedOutput = useWorkspaceStore((s) => s.clearProcessedOutput);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [compareSplit, setCompareSplit] = useState(50);
  const [showSplit, setShowSplit] = useState(false);
  const [peekOriginal, setPeekOriginal] = useState(false);
  const dragRef = useRef<{ active: boolean; startX: number; startY: number; origX: number; origY: number }>({
    active: false,
    startX: 0,
    startY: 0,
    origX: 0,
    origY: 0,
  });

  const fitToStage = useCallback(() => {
    const el = stageRef.current;
    if (!el || !dimensions) {
      setZoom(1);
      setPan({ x: 0, y: 0 });
      return;
    }
    const pad = 40;
    const availW = Math.max(100, el.clientWidth - pad);
    const availH = Math.max(100, el.clientHeight - pad);
    const scale = Math.min(availW / dimensions.width, availH / dimensions.height, 1);
    setZoom(Math.max(MIN_ZOOM, Number(scale.toFixed(3))));
    setPan({ x: 0, y: 0 });
  }, [dimensions]);

  // Auto-fit when a new image finishes decoding
  useEffect(() => {
    fitToStage();
  }, [previewUrl, fitToStage]);

  // Enable split comparison automatically when a processed output first arrives
  useEffect(() => {
    if (processedUrl) {
      setShowSplit(true);
      setCompareSplit(50);
    } else {
      setShowSplit(false);
    }
  }, [processedUrl]);

  // Keyboard shortcuts: '0' = Fit, hold Space = peek original
  useEffect(() => {
    const isTyping = (target: EventTarget | null) => {
      const el = target as HTMLElement | null;
      return Boolean(
        el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)
      );
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (isTyping(e.target)) return;
      if (e.key === '0') {
        fitToStage();
      } else if (e.code === 'Space' && processedUrl && !e.repeat) {
        e.preventDefault();
        setPeekOriginal(true);
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        setPeekOriginal(false);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [fitToStage, processedUrl]);

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.15 : 0.87;
    setZoom((prev) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Number((prev * factor).toFixed(3)))));
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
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

  const zoomPercent = Math.round(zoom * 100);
  const displayProcessed = Boolean(processedUrl) && !peekOriginal;
  const activeUrl = displayProcessed ? processedUrl : previewUrl;

  return (
    <div className="flex h-full min-h-[420px] flex-col rounded-panel border border-border-ink bg-surface-1 overflow-hidden">
      {/* Top Compact Viewport Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-ink bg-surface-1 px-3 py-2">
        {/* Stage Backdrop Switcher */}
        <div
          className="inline-flex items-center gap-1 rounded-control border border-border-ink bg-surface-2 p-0.5"
          role="group"
          aria-label="Canvas stage backdrop"
        >
          {BACKDROP_OPTIONS.map(({ id, label, Icon }) => {
            const active = stageBackdrop === id;
            return (
              <button
                key={id}
                type="button"
                title={label}
                aria-label={label}
                aria-pressed={active}
                onClick={() => setStageBackdrop(id)}
                className={`inline-flex h-6 w-7 items-center justify-center rounded-control transition-colors cursor-pointer ${
                  active
                    ? 'bg-accent text-accent-ink border border-border-ink'
                    : 'text-ink-secondary hover:text-ink-primary'
                }`}
              >
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            );
          })}
        </div>

        {/* Comparison Controls (visible when processed output exists) */}
        {processedUrl && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowSplit((v) => !v)}
              aria-pressed={showSplit}
              className={`inline-flex items-center gap-1.5 rounded-control border border-border-ink px-2.5 py-1 text-[11px] font-semibold tactile-press-sm cursor-pointer ${
                showSplit ? 'bg-accent text-accent-ink' : 'bg-surface-1 text-ink-primary'
              }`}
            >
              <Columns2 className="h-3 w-3" aria-hidden="true" />
              Split
            </button>
            {showSplit && (
              <input
                type="range"
                min={0}
                max={100}
                value={compareSplit}
                onChange={(e) => setCompareSplit(Number(e.target.value))}
                aria-label="Before and after split position"
                className="tactile-range w-24"
              />
            )}
            <span className="hidden sm:inline text-[11px] text-ink-secondary">
              Hold <kbd className="tabular-mono border border-border-subtle rounded-checkbox px-1">Space</kbd> peek
            </span>
          </div>
        )}

        {/* Zoom Controls */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(MIN_ZOOM, Number((z / 1.25).toFixed(3))))}
            aria-label="Zoom out"
            className="inline-flex h-7 w-7 items-center justify-center rounded-control border border-border-ink bg-surface-1 text-ink-primary tactile-press-sm cursor-pointer"
          >
            <Minus className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <span className="tabular-mono min-w-12 text-center text-xs font-semibold text-ink-primary">
            {zoomPercent}%
          </span>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(MAX_ZOOM, Number((z * 1.25).toFixed(3))))}
            aria-label="Zoom in"
            className="inline-flex h-7 w-7 items-center justify-center rounded-control border border-border-ink bg-surface-1 text-ink-primary tactile-press-sm cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={fitToStage}
            title="Fit to viewport (0)"
            className="inline-flex h-7 items-center gap-1 rounded-control border border-border-ink bg-surface-1 px-2.5 text-[11px] font-semibold text-ink-primary tactile-press-sm cursor-pointer"
          >
            <Maximize2 className="h-3 w-3" aria-hidden="true" />
            Fit
          </button>
          <button
            type="button"
            onClick={() => {
              setZoom(1);
              setPan({ x: 0, y: 0 });
            }}
            title="Actual size (1:1)"
            className="inline-flex h-7 items-center gap-1 rounded-control border border-border-ink bg-surface-1 px-2.5 tabular-mono text-[11px] font-semibold text-ink-primary tactile-press-sm cursor-pointer"
          >
            <Square className="h-2.5 w-2.5" aria-hidden="true" />
            1:1
          </button>
        </div>
      </div>

      {/* Optical Stage */}
      <div
        ref={stageRef}
        onWheel={handleWheel}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        className={`relative flex flex-1 min-h-[340px] items-center justify-center overflow-hidden select-none cursor-grab active:cursor-grabbing ${stageBgClass}`}
      >
        {activeUrl && (
          <div
            style={{
              transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
              transformOrigin: 'center center',
            }}
            className="relative inline-block will-change-transform"
          >
            {/* Base image (Original when split active, otherwise activeUrl) */}
            <img
              src={showSplit && processedUrl ? previewUrl ?? activeUrl : activeUrl}
              alt={name || 'Loaded image preview'}
              draggable={false}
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

        {/* Active View Label + quick Clear Preview button */}
        {processedUrl && (
          <div className="absolute top-3 left-3 inline-flex items-center gap-1.5 rounded-control border border-border-ink bg-surface-1 pl-2.5 pr-1.5 py-0.5 text-[11px] font-semibold text-ink-primary">
            <span className="pointer-events-none">
              {peekOriginal
                ? 'Original (Peek)'
                : showSplit
                  ? `Original | ${processedMeta?.label || 'Processed'}`
                  : processedMeta?.label || 'Processed'}
            </span>
            <button
              type="button"
              onClick={clearProcessedOutput}
              title="Clear processed preview"
              aria-label="Clear processed preview"
              className="inline-flex h-4 w-4 items-center justify-center rounded-control hover:bg-surface-2 text-ink-secondary hover:text-ink-primary cursor-pointer"
            >
              <X className="h-3 w-3" aria-hidden="true" />
            </button>
          </div>
        )}

        {/* Loading Pill */}
        {isLoading && (
          <div className="pointer-events-none absolute top-3 right-3 inline-flex items-center gap-2 rounded-control border border-border-ink bg-accent px-3 py-1 text-xs font-semibold text-accent-ink">
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            <span>{loadingLabel || 'Processing…'}</span>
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
