import { useLanguage } from '../../i18n';
import { Dropzone } from './Dropzone';
import { SharePhoto } from './SharePhoto';
import {
  Columns2,
  Maximize2,
  Minus,
  Plus,
  Square,
} from 'lucide-react';
import { memo, type Dispatch, type SetStateAction } from 'react';
import type { createPeekControl } from './peek';

const MAX_ZOOM = 8;

interface ToolbarProps {
  peek?: ReturnType<typeof createPeekControl>['handlers'];
  peeking: boolean;
  picker: React.Ref<HTMLButtonElement>;
  canCompare: boolean;
  showSplit: boolean;
  toggleSplit: () => void;
  compareSplit: number;
  setCompareSplit: (value: number) => void;
  zoom: number;
  setZoom: Dispatch<SetStateAction<number>>;
  resetPan: () => void;
  fitToStage: () => void;
}

export const ViewportToolbar = memo(function ViewportToolbar({
  picker, peek, peeking, canCompare, showSplit, toggleSplit, compareSplit, setCompareSplit,
  zoom, setZoom, resetPan, fitToStage,
}: ToolbarProps) {
  const { t } = useLanguage();
  const zoomPercent = Number((zoom * 100).toFixed(1));

  return (
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-table border border-border-ink bg-surface-1 px-3 py-2">
        <div className="flex flex-wrap items-center gap-2">
          <Dropzone triggerRef={picker} className="bg-accent text-accent-ink hover:bg-accent-hover">Change Image</Dropzone>
          <SharePhoto />
        </div>
        {/* Reserve the split controls during peek so the held button stays under the pointer. */}
        {canCompare && (
          <div className={'flex items-center gap-2' + (peeking ? ' invisible' : '')}>
            <button
              type="button"
              onClick={toggleSplit}
              aria-pressed={showSplit}
              className={`inline-flex items-center gap-1.5 rounded-control border border-border-ink px-2.5 py-1 text-[11px] font-semibold tactile-press-sm cursor-pointer ${
                showSplit ? 'bg-accent text-accent-ink' : 'bg-surface-1 text-ink-primary'
              }`}
            >
              <Columns2 className="h-3 w-3" aria-hidden="true" />
              {t('Split')}
            </button>
            <input
                dir="ltr" type="range"
                min={0}
                max={100}
                value={compareSplit}
                onChange={(e) => setCompareSplit(Number(e.target.value))}
                aria-label="Percentage of processed output"
                className="tactile-range w-24"
            />
          </div>
        )}
        {peek && <button type="button" {...peek} aria-pressed={peeking}
          onContextMenu={event => event.preventDefault()}
          className="inline-flex min-h-11 touch-none select-none items-center gap-1.5 rounded-control border border-border-ink px-3 text-xs font-semibold aria-pressed:bg-accent aria-pressed:text-accent-ink">
          Hold <kbd className="rounded-checkbox border px-1 font-mono">Space</kbd> peek
        </button>}

        {/* Zoom Controls */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(Math.min(z, 0.005), z / 1.25))}
            aria-label={t('Zoom out')}
            className="inline-flex h-9 w-9 items-center justify-center rounded-control border border-border-ink bg-surface-1 text-ink-primary tactile-press-sm cursor-pointer"
          >
            <Minus className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <span className="tabular-mono min-w-12 text-center text-xs font-semibold text-ink-primary">
            {zoomPercent}%
          </span>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(MAX_ZOOM, z * 1.25))}
            aria-label={t('Zoom in')}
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
});
