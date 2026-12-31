import { LayerJogWheel } from './LayerJogWheel';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ChevronDown, ChevronUp, X } from 'lucide-react';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import { deckWheel, visibleLayers } from './imageDeck';

export function ImageTray({ children, zoomed }: { children: ReactNode; zoomed: boolean }) {
  const history = useWorkspaceStore(s => s.history);
  const index = useWorkspaceStore(s => s.layerIndex);
  const select = useWorkspaceStore(s => s.selectImage);
  const cycle = useWorkspaceStore(s => s.cycleLayer);
  const remove = useWorkspaceStore(s => s.removeCurrentLayer);
  const enabled = useWorkspaceStore(s => s.layers);
  const [open, toggle] = useState(true);
  const expanded = enabled && open;
  const deck = useRef<HTMLDivElement>(null);
  const count = history.length + 1;
  const layers = visibleLayers(history, index, expanded);
  const scrollable = count > 1 && !zoomed && expanded;

  useEffect(() => {
    const node = deck.current;
    if (!node || !scrollable) return;
    const wheel = deckWheel(cycle, () => !!node.querySelector('[data-drawing-surface]'));
    node.addEventListener('wheel', wheel, { passive: false });
    return () => node.removeEventListener('wheel', wheel);
  }, [cycle, scrollable]);

  return <>
    <div className="layer-frame">
      <div ref={deck} className="image-deck relative" style={{ marginBottom: layers.length * 10 }}>
        {layers.map(({ previewUrl, name }, i) => {
          const depth = i + 1;
          return <button key={previewUrl} aria-label={'Select ' + name} title={name}
            className="deck-layer absolute inset-0 overflow-hidden rounded-table border border-border-ink bg-surface-canvas"
            style={{ transform: `translate3d(0,${depth * 10}px,${-depth * 2}px) scale(${1 - depth * 0.04}) rotateX(${depth * 1.5}deg)` }}
            onClick={() => void select(previewUrl)}>
            <img src={previewUrl} alt="" draggable={false} className="size-full object-cover object-bottom"
              style={{ opacity: 1 - depth * 0.11 }} />
          </button>;
        })}
        {children}
      </div>
      {expanded && count > 1 && <LayerJogWheel count={count} index={index} select={next => {
        const target = history[next > index ? next - 1 : next];
        if (next !== index && target) void select(target.previewUrl);
      }} />}
    </div>
    {count > 1 && <div role="group" aria-label="Image layers"
      className="flex max-w-full flex-wrap items-center justify-center self-center rounded-full border border-border-ink bg-surface-1 px-1 text-xs font-semibold">
      <button className="grid size-11 place-items-center hover:text-accent" aria-label="Previous image" onClick={() => void cycle(-1)}>
        <ChevronUp size={17} />
      </button>
      <span className="font-mono" aria-live="polite">{index + 1} / {count}</span>
      <button className="grid size-11 place-items-center hover:text-accent" aria-label="Next image" onClick={() => void cycle(1)}>
        <ChevronDown size={17} />
      </button>
      {enabled && <button className="min-h-11 px-2 hover:text-accent" aria-expanded={expanded} onClick={() => toggle(!expanded)}>
        {expanded ? 'Hide layers' : 'Show layers (' + count + ')'}
      </button>}
      <button className="grid size-11 place-items-center hover:text-danger" aria-label="Remove current image"
        onClick={() => void remove()}><X size={15} /></button>
    </div>}
  </>;
}
