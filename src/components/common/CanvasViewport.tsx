import { ChevronsLeftRight } from 'lucide-react';
import { createPeekControl } from './peek';
import { ImageTray } from './ImageTray';
import { ViewportToolbar } from './ViewportToolbar';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import { ViewportFooter } from './ViewportFooter';

export function CanvasViewport({ overlayRef }: { overlayRef: React.Ref<HTMLDivElement> }) {
  const previewUrl = useWorkspaceStore((s) => s.previewUrl);
  const processedUrl = useWorkspaceStore((s) => s.processedUrl);
  const processedMeta = useWorkspaceStore((s) => s.processedMeta);
  const name = useWorkspaceStore((s) => s.name);
  const dimensions = useWorkspaceStore((s) => s.dimensions);

  const picker = useRef<HTMLButtonElement>(null);
  const moved = useRef(false);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [fitZoom, setFitZoom] = useState(1);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [compareSplit, setCompareSplit] = useState(100);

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
  const showSplit = comparable && compareSplit < 100;
  const width = comparable ? dimensions?.width : processedMeta?.width;
  const height = comparable ? dimensions?.height : processedMeta?.height;
  const fitToStage = useCallback(() => {
    const el = stageRef.current;
    if (!el || !width || !height) {
      setZoom(1);
      setPan({ x: 0, y: 0 });
      return;
    }
    const fit = Math.min(el.getBoundingClientRect().width / width, 8);
    setFitZoom(fit);
    setZoom(fit);
    setPan({ x: 0, y: 0 });
  }, [width, height]);

  // Auto-fit when a new image finishes decoding
  useLayoutEffect(() => {
    moved.current = false;
    dragRef.current.active = false;
    fitToStage();
    const observer = new ResizeObserver(fitToStage);
    if (stageRef.current) observer.observe(stageRef.current);
    return () => observer.disconnect();
  }, [previewUrl, fitToStage]);

  const canCompare = Boolean(processedUrl) && comparable;
  useEffect(() => { setCompareSplit(100); }, [canCompare, previewUrl]);

  const [peek] = useState(() => createPeekControl(setPeekOriginal));
  const hasOutput = Boolean(processedUrl);
  useEffect(() => {
    if (!hasOutput) return;
    window.addEventListener('keydown', peek.keydown, true);
    window.addEventListener('keyup', peek.keyup, true);
    window.addEventListener('blur', peek.blur);
    return () => {
      window.removeEventListener('keydown', peek.keydown, true);
      window.removeEventListener('keyup', peek.keyup, true);
      window.removeEventListener('blur', peek.blur);
      peek.blur();
    };
  }, [hasOutput, peek]);

  useEffect(() => {
    function fit(e: KeyboardEvent) {
      if (e.key === '0' && !e.ctrlKey && !e.metaKey && !e.altKey &&
        !(e.target as HTMLElement)?.closest?.('input,textarea,select,[contenteditable="true"]')) fitToStage();
    }
    window.addEventListener('keydown', fit);
    return () => window.removeEventListener('keydown', fit);
  }, [fitToStage]);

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

  const displayProcessed = Boolean(processedUrl) && !peekOriginal;
  const activeUrl = displayProcessed ? processedUrl : previewUrl;

  return (
    <div className="preview-column flex min-w-0 flex-col gap-2"
      style={{ '--ratio': (width || 1) / (height || 1), '--native': (width || 1) * zoom + 'px' } as React.CSSProperties}>
      <ViewportToolbar picker={picker}
        peek={hasOutput ? peek.handlers : undefined} peeking={peekOriginal}
        canCompare={canCompare}
        showSplit={showSplit} toggleSplit={() => setCompareSplit(showSplit ? 100 : 50)}
        compareSplit={compareSplit} setCompareSplit={setCompareSplit}
        zoom={zoom} setZoom={next => { setPan({ x: 0, y: 0 }); setZoom(next); }} fitToStage={fitToStage}
        resetPan={() => setPan({ x: 0, y: 0 })}
      />
      {/* Measure available space independently of the zoomed frame. */}
      <div ref={stageRef} aria-hidden="true" className="stage-limit"
        style={{ '--ratio': (width || 1) / (height || 1), '--native': (width || 1) * 8 + 'px' } as React.CSSProperties} />
      <ImageTray zoomed={zoom > fitZoom + 0.0001}>
        <div key={previewUrl}
          onClick={e => {
            if (!moved.current && !e.currentTarget.querySelector('svg[aria-label]') && !(e.target as Element).closest('button')) picker.current?.click();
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
          className="photo-stage absolute inset-0 flex items-center justify-center overflow-hidden select-none rounded-table ring-1 ring-border-ink cursor-pointer active:cursor-grabbing bg-surface-canvas"
        >
          {activeUrl && (
            <div
              style={{
                width: width && width * zoom, height: height && height * zoom,
                transform: `translate(${pan.x}px, ${pan.y}px)`,
              }}
              className="relative shrink-0"
            >
              <img src={activeUrl} alt={displayProcessed ? processedMeta?.label || 'Processed output' : name || 'Loaded image preview'} draggable={false}
                className="block size-full max-w-none pointer-events-none object-contain"
                style={{ clipPath: showSplit && displayProcessed ? `inset(0 ${100 - compareSplit}% 0 0)` : undefined }} />
              <div ref={overlayRef} className="absolute inset-0" />
              {canCompare && displayProcessed && previewUrl && <>
                {showSplit && <img src={previewUrl} alt="Original" draggable={false}
                  style={{ clipPath: `inset(0 0 0 ${compareSplit}%)` }}
                  className="absolute inset-0 size-full max-w-none pointer-events-none" />}
                <button type="button" aria-label="Drag to compare output with original"
                  className="split-handle absolute inset-y-0 flex w-11 touch-none items-center justify-center"
                  style={{ left: `clamp(0px, calc(${compareSplit}% - 22px), max(0px, 100% - 44px))` }}
                  onClick={e => { if (!e.detail) setCompareSplit(showSplit ? 100 : 50); }}
                  onPointerDown={e => {
                    if (e.button === 0 && e.isPrimary) e.currentTarget.setPointerCapture(e.pointerId);
                  }}
                  onPointerMove={e => {
                    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
                    const box = e.currentTarget.parentElement!.getBoundingClientRect();
                    setCompareSplit(Math.max(0, Math.min(100, Math.round(100 * (e.clientX - box.left) / box.width))));
                  }}>
                  <span className="relative z-10 grid size-9 place-items-center rounded-full border border-border-ink bg-surface-1 text-ink-primary shadow-tactile">
                    <ChevronsLeftRight size={18} />
                  </span>
                </button>
                <span className="pointer-events-none absolute inset-y-0 w-0.5 bg-accent ring-1 ring-surface-1"
                  style={{ left: `calc(${compareSplit}% - 1px)` }} />
              </>}
            </div>
          )}
        </div>
      </ImageTray>

      <ViewportFooter name={name} peekOriginal={peekOriginal} showSplit={showSplit} />
    </div>
  );
}
