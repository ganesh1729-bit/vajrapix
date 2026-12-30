import { ChevronsLeftRight } from 'lucide-react';
import { createPeekControl } from './peek';
import { viewportFit } from './viewportFit';
import { ImageTray } from './ImageTray';
import { ViewportToolbar } from './ViewportToolbar';
import { memo, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import { ViewportFooter } from './ViewportFooter';
import { ForensicLoupe, type LensControls } from '../../features/forensics/ForensicLoupe';
import { defaults, ForensicToolbar, RegionsOverlay, useStageSelection } from '../../features/forensics/ForensicStage';

export const CanvasViewport = memo(function CanvasViewport({ overlayRef }: { overlayRef: React.Ref<HTMLDivElement> }) {
  const previewUrl = useWorkspaceStore((s) => s.previewUrl);
  const processedUrl = useWorkspaceStore((s) => s.processedUrl);
  const processedMeta = useWorkspaceStore((s) => s.processedMeta);
  const name = useWorkspaceStore((s) => s.name);
  const dimensions = useWorkspaceStore((s) => s.dimensions);
  const forensic = useWorkspaceStore(s => s.activeTab === 'forensics');
  const selection = useStageSelection(s => s.selection);
  const lab = forensic && selection?.source === previewUrl ? selection : null;
  const frame = useRef<HTMLDivElement>(null);
  const photo = useRef<HTMLImageElement>(null);
  const output = useRef<HTMLImageElement>(null);
  const lens = useRef<LensControls>(null);
  const [settings, configure] = useState(defaults);
  const hasRegions = Boolean(lab?.regions.length || lab?.pairs.length);
  const hasLayer = Boolean(processedUrl || hasRegions);
  const power = lab ? settings.power : 0;

  const picker = useRef<HTMLButtonElement>(null);
  const moved = useRef(false);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [fitZoom, setFitZoom] = useState(1);
  const manualZoom = useRef(false);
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

  const comparable = processedMeta?.comparable !== false && (lab || !dimensions || !processedMeta?.width || !processedMeta.height ||
    Math.abs(dimensions.width / dimensions.height - processedMeta.width / processedMeta.height) < 0.01);
  const showSplit = comparable && compareSplit < 100;
  const width = comparable ? dimensions?.width : processedMeta?.width;
  const height = comparable ? dimensions?.height : processedMeta?.height;
  const fitToStage = useCallback(() => {
    const fit = viewportFit(stageRef.current?.getBoundingClientRect().width ?? 0,
      frame.current?.getBoundingClientRect(), width, height);
    if (!fit) return;
    manualZoom.current = false;
    setFitZoom(fit);
    setZoom(fit);
    setPan({ x: 0, y: 0 });
  }, [width, height]);

  // Auto-fit when a new image finishes decoding
  useLayoutEffect(() => {
    moved.current = false;
    dragRef.current.active = false;
    fitToStage();
    // Toolbar wrapping can add or remove a scrollbar. Keep explicit zoom and pan
    // stable, and avoid alternating between two fit widths on successive frames.
    let lastWidth = stageRef.current?.getBoundingClientRect().width ?? 0;
    const observer = new ResizeObserver(() => {
      const next = stageRef.current?.getBoundingClientRect().width ?? 0;
      const fit = viewportFit(next, frame.current?.getBoundingClientRect(), width, height);
      if (!fit) { lastWidth = 0; return; }
      if (lastWidth && next >= lastWidth && next - lastWidth < 18) return;
      lastWidth = next;
      if (manualZoom.current) setFitZoom(fit);
      else fitToStage();
    });
    if (stageRef.current) observer.observe(stageRef.current);
    return () => observer.disconnect();
  }, [previewUrl, fitToStage, width, height]);

  const canCompare = Boolean(processedUrl && comparable);
  useEffect(() => { setCompareSplit(100); }, [canCompare, previewUrl]);

  const [peek] = useState(() => createPeekControl(setPeekOriginal));
  const hasOutput = Boolean(processedUrl || hasRegions);
  useLayoutEffect(() => { configure(defaults); }, [previewUrl, forensic]);
  useLayoutEffect(() => {
    if (lab) configure(prev => ({ ...prev, original: false }));
  }, [lab, processedUrl]);
  useLayoutEffect(() => {
    const target = lab?.preview?.target, stage = frame.current;
    if (!target || !stage || !dimensions) return;
    const center = (fraction: number, size: number, viewport: number) => {
      const limit = Math.max(0, (size * zoom - viewport) / 2);
      return Math.max(-limit, Math.min(limit, (.5 - fraction) * size * zoom));
    };
    setPan({
      x: center(target.x + target.w / 2, dimensions.width, stage.clientWidth),
      y: center(target.y + target.h / 2, dimensions.height, stage.clientHeight),
    });
  }, [lab?.preview, dimensions, zoom]);
  useLayoutEffect(() => {
    if (!lab?.preview?.target) return;
    configure(prev => ({ ...prev, overlay: true, power: prev.power || 4, opacity: prev.opacity || 100 }));
    setCompareSplit(100);
  }, [lab?.preview]);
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
    if (power && !(e.target as Element).closest('button')) lens.current?.track(e.clientX, e.clientY);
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

  const resetPan = useCallback(() => setPan({ x: 0, y: 0 }), []);
  const adjustZoom = useCallback((next: React.SetStateAction<number>) => {
    manualZoom.current = true;
    resetPan();
    setZoom(next);
  }, [resetPan]);
  const toggleSplit = useCallback(() => setCompareSplit(showSplit ? 100 : 50), [showSplit]);
  const digest = useWorkspaceStore(s => s.inspectResult?.sha256);
  const original = peekOriginal || Boolean(lab && settings.original);
  const displayProcessed = Boolean(processedUrl) && !original;
  const activeUrl = displayProcessed ? processedUrl : previewUrl;
  const opacity = lab && !original ? settings.opacity : 0;
  const transform = `translate(${pan.x}px, ${pan.y}px)`;

  return (
    <div data-zoomed={zoom > fitZoom + 0.0001} className="preview-column flex min-w-0 flex-col gap-2"
      style={{ '--ratio': (width || 1) / (height || 1), '--native': (width || 1) * zoom + 'px' } as React.CSSProperties}>
      <ViewportToolbar picker={picker}
        peek={hasOutput ? peek.handlers : undefined} peeking={original}
        canCompare={canCompare && !original}
        showSplit={showSplit} toggleSplit={toggleSplit}
        compareSplit={compareSplit} setCompareSplit={setCompareSplit}
        zoom={zoom} setZoom={adjustZoom} fitToStage={fitToStage}
        resetPan={resetPan}
      />
      {lab && <ForensicToolbar value={settings} change={patch => configure(prev => ({ ...prev, ...patch }))}
        hasLayer={hasLayer} hasRegions={hasRegions} peeking={peekOriginal} />}
      {/* Measure available space independently of the zoomed frame. */}
      <div ref={stageRef} aria-hidden="true" className="stage-limit"
        style={{ '--ratio': (width || 1) / (height || 1), '--native': (width || 1) * 8 + 'px' } as React.CSSProperties} />
      <ImageTray zoomed={zoom > fitZoom + 0.0001}>
        <div key={previewUrl} ref={frame}
          onClick={e => {
            if (power) {
              if (!moved.current && !(e.target as Element).closest('button')) lens.current?.toggle(e.clientX, e.clientY);
              return;
            }
            if (!moved.current && !e.currentTarget.querySelector('svg[aria-label]') && !(e.target as Element).closest('button')) picker.current?.click();
          }}
          onKeyDown={e => {
            if (power && e.target === e.currentTarget && lens.current?.nudge(e.key)) {
              e.preventDefault();
              e.stopPropagation();
              return;
            }
            if (e.target === e.currentTarget && e.key === 'Enter') picker.current?.click();
          }}
          tabIndex={0}
          aria-label={power ? 'Click to lock or unlock the loupe. Use arrows to move one pixel, drag to pan, hold Space for original.' :
            'Image preview. Click to change image, drag to pan, press 0 to fit, or hold Space to see the original.'}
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
                transform,
              }}
              className="relative shrink-0"
            >
              {lab && previewUrl && <img ref={photo} src={previewUrl} alt={name} draggable={false}
                className="pointer-events-none absolute inset-0 size-full max-w-none object-contain"
                style={{ visibility: displayProcessed && opacity === 100 && !showSplit ? 'hidden' : 'visible' }} />}
              {(!lab || processedUrl) && <img ref={output} src={lab ? processedUrl! : activeUrl} alt={displayProcessed ? processedMeta?.label || 'Processed output' : name || 'Loaded image preview'} draggable={false}
                className="block size-full max-w-none pointer-events-none object-contain"
                style={{ position: lab ? 'absolute' : undefined, opacity: lab ? opacity / 100 : undefined,
                  objectFit: lab ? 'fill' : undefined,
                  clipPath: showSplit && displayProcessed ? `inset(0 ${100 - compareSplit}% 0 0)` : undefined }} />}
              <div ref={overlayRef} className="absolute inset-0" />
              {lab && settings.overlay && opacity > 0 && <div className="pointer-events-none absolute inset-0"
                style={{ opacity: opacity / 100 }}>
                <RegionsOverlay selection={lab} split={canCompare ? compareSplit : 100} />
              </div>}
              {canCompare && displayProcessed && previewUrl && <>
                {showSplit && !lab && <img src={previewUrl} alt="Original" draggable={false}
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
          {dimensions && digest && <div aria-hidden="true" className="photo-scan">
            <span>{dimensions.width} × {dimensions.height} · SHA-256 {digest.slice(0, 8)}</span>
          </div>}
          {!!power && <ForensicLoupe controls={lens} stage={frame} photo={photo} output={output}
            power={power} preview={lab?.preview} split={canCompare ? compareSplit : 100}
            opacity={opacity} />}
        </div>
      </ImageTray>

      <ViewportFooter name={name} peekOriginal={original} showSplit={showSplit && !original} />
    </div>
  );
});
