import { memo } from 'react';
import { Loader2 } from 'lucide-react';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import { formatBytes, formatMimeShort } from '../../utils/format';

export const ViewportFooter = memo(function ViewportFooter({ name, peekOriginal, showSplit }: {
  name: string;
  peekOriginal: boolean;
  showSplit: boolean;
}) {
  const processedUrl = useWorkspaceStore((s) => s.processedUrl);
  const processedMeta = useWorkspaceStore((s) => s.processedMeta);
  const mimeType = useWorkspaceStore((s) => s.mimeType);
  const sizeBytes = useWorkspaceStore((s) => s.sizeBytes);
  const dimensions = useWorkspaceStore((s) => s.dimensions);
  const isLoading = useWorkspaceStore((s) => s.isLoading);
  const loadingLabel = useWorkspaceStore((s) => s.loadingLabel);
  const cancel = useWorkspaceStore((s) => s.resetWorker);
  return (
    <div className="image-footer flex flex-wrap items-center gap-2 rounded-table border border-border-ink bg-surface-1 px-2 py-2 text-[11px] text-ink-secondary">
      {processedUrl && processedMeta?.label === 'AI depth' && !peekOriginal &&
        <div className="flex basis-full items-center gap-2 font-mono" aria-label="Relative depth">
          Far <span className="h-2 flex-1 rounded-full" aria-hidden="true"
            style={{ background: 'linear-gradient(to right,#000004,#1f0c48,#550f6d,#88226a,#ba3655,#e35933,#f98c0a,#f9c932,#fcffa4)' }} />
          → Near
        </div>}
      {/* Active View Label */}
      {processedUrl && !isLoading && (
        <div className="inline-flex basis-full items-center gap-1.5 rounded-control border border-border-ink bg-surface-1 pl-2.5 pr-1.5 py-0.5 text-[11px] font-semibold text-ink-primary">
          <span className="pointer-events-none">
            {peekOriginal
              ? 'Original (Peek)'
              : showSplit
                ? `${processedMeta?.label || 'Processed'} | Original`
                : processedMeta?.label || 'Processed'}
          </span>

        </div>
      )}

      {/* Loading Pill */}
      {isLoading && (
        <div className="inline-flex basis-full items-center gap-2 rounded-control text-xs font-semibold text-ink-primary">
          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
          <span>{loadingLabel || 'Processing…'}</span>
          <button className="p-2 underline" onClick={cancel}>Cancel</button>
        </div>
      )}
      <span className="min-w-0 flex-1 truncate font-medium text-ink-primary" title={name}>
        {name}
      </span>
      <div className="flex shrink-0 max-w-full flex-wrap items-center gap-x-2 gap-y-1 whitespace-nowrap tabular-mono [&>span]:shrink-0">
        {dimensions && (
          <span>
            {peekOriginal ? dimensions.width : processedMeta?.width ?? dimensions.width} × {peekOriginal ? dimensions.height : processedMeta?.height ?? dimensions.height} px
          </span>
        )}
        <span>{formatBytes(sizeBytes)}</span>
        {processedMeta?.sizeBytes && <span>→ {formatBytes(processedMeta.sizeBytes)}</span>}
        <span className="rounded-control border border-border-subtle bg-surface-2 px-2 py-0.5 font-semibold text-ink-primary">
          {formatMimeShort(peekOriginal ? mimeType : processedMeta?.mimeType ?? mimeType)}
        </span>
        {processedMeta?.durationMs !== undefined && (
          <span className="text-accent font-semibold">
            {processedMeta.durationMs} ms
          </span>
        )}
      </div>
    </div>
  );
});
