import { StageOverlay } from '../common/stageOverlay';
import { useState, type ReactNode } from 'react';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import { tool } from '../../config/tools';
import { CanvasViewport } from '../common/CanvasViewport';
import { Dropzone } from '../common/Dropzone';
import { EmptyState } from '../common/EmptyState';
import { InlineErrorBanner } from '../common/ToastBanner';

export function WorkspaceShell({ children }: { children: ReactNode }) {
  const [overlay, setOverlay] = useState<HTMLDivElement | null>(null);
  const preview = useWorkspaceStore(s => s.previewUrl);
  const layers = useWorkspaceStore(s => s.layers);
  const page = useWorkspaceStore(s => s.page);
  const navigate = useWorkspaceStore(s => s.navigate);
  const tab = useWorkspaceStore(s => s.activeTab);
  const name = useWorkspaceStore(s => s.name);
  const entry = tool(page);

  if (page === 'home') return <main className="mx-auto w-full max-w-[1360px] space-y-4 px-4 py-5 lg:px-6">
    <InlineErrorBanner />
    {name && <button className="w-full truncate rounded-table bg-accent-soft p-3 text-sm font-bold"
      onClick={() => navigate(preview ? tab : 'vault')}>Resume {name} →</button>}
    <EmptyState />
  </main>;

  return <main className="flex w-full min-w-0 flex-1 flex-col gap-3 px-4 py-5 lg:px-6">
    <InlineErrorBanner />
    {!preview ? <section className="specimen m-auto flex min-h-80 w-full max-w-2xl flex-col items-center justify-center gap-4 rounded-panel border border-dashed border-border-subtle p-6 text-center">
      <entry.icon className={entry.color} size={32} />
      <h2 className="text-2xl font-bold">{entry.label}</h2>
      <p className="text-sm text-ink-secondary">{entry.shortDescription}. Drop an image here or paste from your clipboard.</p>
      <Dropzone className="inline-flex bg-surface-1">Choose image</Dropzone>
    </section> : <div className="flex min-w-0 flex-col items-start gap-4 lg:flex-row">
      <div data-layers={layers} className="w-full min-w-0 lg:sticky lg:top-4 xl:top-20 lg:flex-1">
        <CanvasViewport overlayRef={setOverlay} />
      </div>
      <aside className="flex w-full flex-col gap-4 lg:w-[clamp(460px,36vw,560px)] lg:shrink-0">
        <StageOverlay.Provider value={overlay}>{children}</StageOverlay.Provider>
      </aside>
    </div>}
  </main>;
}
