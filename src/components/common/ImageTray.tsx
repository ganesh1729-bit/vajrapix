import { useState } from 'react';
import { ChevronDown, Layers, X } from 'lucide-react';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import { formatBytes, formatMimeShort } from '../../utils/format';

export function ImageTray() {
  const items = useWorkspaceStore(s => s.history);
  const select = useWorkspaceStore(s => s.selectImage);
  const remove = useWorkspaceStore(s => s.removeImage);
  const [expanded, toggle] = useState(true);
  if (!items.length) return null;

  return <section aria-label="Previous images" className="mt-2 min-w-0">
    <button className="flex min-h-11 w-full items-center gap-2 px-2 text-xs font-semibold"
      aria-expanded={expanded} aria-controls="session-images" onClick={() => toggle(!expanded)}>
      <Layers size={16} className="text-accent" />
      {expanded ? 'Hide' : 'Show'} ({items.length} {items.length === 1 ? 'image' : 'images'})
      <ChevronDown size={16} className={expanded ? 'rotate-180' : ''} />
    </button>
    <ul id="session-images" hidden={!expanded} className="max-h-56 overflow-y-auto px-1 pb-2 editorial-scroll">
      {items.map(({ previewUrl, name, dimensions, sizeBytes, mimeType }) =>
        <li key={previewUrl} className="relative flex items-center rounded-table border border-border-ink bg-surface-1 shadow-tactile -mt-1 first:mt-0 hover:bg-surface-2 focus-within:z-10">
          <button className="flex min-w-0 flex-1 items-center gap-3 p-2.5 text-left" title={name}
            onClick={() => void select(previewUrl)}>
            <img src={previewUrl} alt="" loading="lazy" className="size-11 shrink-0 rounded-control bg-surface-canvas object-contain" />
            <span className="min-w-0">
              <span className="block truncate text-sm font-semibold">{name}</span>
              <span className="block font-mono text-[11px] text-ink-secondary">
                {dimensions.width}×{dimensions.height} · {formatBytes(sizeBytes)} · {formatMimeShort(mimeType)}
              </span>
            </span>
          </button>
          <button aria-label={'Remove ' + name} className="grid size-11 shrink-0 place-items-center hover:text-danger"
            onClick={() => remove(previewUrl)}><X size={16} /></button>
        </li>)}
    </ul>
  </section>;
}
