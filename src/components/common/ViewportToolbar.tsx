import { Dropzone } from './Dropzone';
import { SharePhoto } from './SharePhoto';
import {
  Columns2,
  Grid,
  Maximize2,
  Minus,
  Moon,
  Plus,
  Square,
  Sun,
} from 'lucide-react';
import type { Dispatch, SetStateAction } from 'react';
import { useWorkspaceStore, type StageBackdrop } from '../../store/useWorkspaceStore';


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

interface ToolbarProps {
  picker: React.Ref<HTMLButtonElement>;
  canCompare: boolean;
  showSplit: boolean;
  setShowSplit: Dispatch<SetStateAction<boolean>>;
  compareSplit: number;
  setCompareSplit: (value: number) => void;
  zoom: number;
  setZoom: Dispatch<SetStateAction<number>>;
  resetPan: () => void;
  fitToStage: () => void;
}

export function ViewportToolbar({
  picker, canCompare, showSplit, setShowSplit, compareSplit, setCompareSplit,
  zoom, setZoom, resetPan, fitToStage,
}: ToolbarProps) {
  const stageBackdrop = useWorkspaceStore(s => s.stageBackdrop);
  const setStageBackdrop = useWorkspaceStore(s => s.setStageBackdrop);
  const zoomPercent = Number((zoom * 100).toFixed(1));

  return (
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-ink bg-surface-1 px-3 py-2">
        <div className="flex flex-wrap items-center gap-2">
          <Dropzone triggerRef={picker} className="bg-accent text-accent-ink hover:bg-accent-hover">Change Image</Dropzone>
          <SharePhoto />
        </div>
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
                className={`inline-flex h-8 w-8 items-center justify-center rounded-control transition-colors cursor-pointer ${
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
        {canCompare && (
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
            onClick={() => setZoom((z) => Math.max(Math.min(z, 0.25), z / 1.25))}
            aria-label="Zoom out"
            className="inline-flex h-9 w-9 items-center justify-center rounded-control border border-border-ink bg-surface-1 text-ink-primary tactile-press-sm cursor-pointer"
          >
            <Minus className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <span className="tabular-mono min-w-12 text-center text-xs font-semibold text-ink-primary">
            {zoomPercent}%
          </span>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(MAX_ZOOM, Math.max(0.25, z * 1.25)))}
            aria-label="Zoom in"
            className="inline-flex h-9 w-9 items-center justify-center rounded-control border border-border-ink bg-surface-1 text-ink-primary tactile-press-sm cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={fitToStage}
            title="Fit to viewport (0)"
            className="inline-flex h-9 items-center gap-1 rounded-control border border-border-ink bg-surface-1 px-2.5 text-[11px] font-semibold text-ink-primary tactile-press-sm cursor-pointer"
          >
            <Maximize2 className="h-3 w-3" aria-hidden="true" />
            Fit
          </button>
          <button
            type="button"
            onClick={() => {
              setZoom(1);
              resetPan();
            }}
            title="Actual size (1:1)"
            className="inline-flex h-9 items-center gap-1 rounded-control border border-border-ink bg-surface-1 px-2.5 tabular-mono text-[11px] font-semibold text-ink-primary tactile-press-sm cursor-pointer"
          >
            <Square className="h-2.5 w-2.5" aria-hidden="true" />
            1:1
          </button>
        </div>
      </div>
  );
}
