import { useLanguage } from '../../i18n';
import { useCompareRequest, ViewerHost } from './caseState';
import { StageOverlay } from '../common/stageOverlay';
import { lazy, Suspense, useState, type ReactNode } from 'react';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import { tool } from '../../config/tools';
import { Dropzone } from '../common/Dropzone';
import { PhotoButton } from '../common/PhotoButton';
import { InlineErrorBanner } from '../common/ToastBanner';

const Home = lazy(() => import('../../features/home/Home'));
const GuideButton = lazy(() => import('../common/VisualGuide').then(m => ({ default: m.GuideButton })));
const CanvasViewport = lazy(() => import('../common/CanvasViewport').then(m => ({ default: m.CanvasViewport })));

export function WorkspaceShell({ children }: { children: ReactNode }) {
  const { t } = useLanguage();
  const [host, setHost] = useState<HTMLDivElement | null>(null);
  const [overlay, setOverlay] = useState<HTMLDivElement | null>(null);
  const preview = useWorkspaceStore(s => s.previewUrl);
  const canCompare = useWorkspaceStore(s => s.history.length > 0 && !s.isLoading && !!s.inspectResult);
  const layers = useWorkspaceStore(s => s.layers);
  const page = useWorkspaceStore(s => s.page);
  const navigate = useWorkspaceStore(s => s.navigate);
  const tab = useWorkspaceStore(s => s.activeTab);
  const name = useWorkspaceStore(s => s.name);
  const entry = tool(page);

  if (page === 'home') return <main className="mx-auto w-full max-w-[1360px] space-y-4 px-4 py-5 lg:px-6">
    <InlineErrorBanner />
    {name && <button className="w-full truncate rounded-table bg-accent-soft p-3 text-sm font-bold"
      onClick={() => navigate(preview ? tab : 'vault')}>{t('Resume {{name}} →', { name })}</button>}
    <Home />
  </main>;

  return <main className="flex w-full min-w-0 flex-1 flex-col gap-3 px-5 py-5 lg:px-8">
    <InlineErrorBanner />
    {!preview ? <section className="specimen m-auto flex min-h-80 w-full max-w-2xl flex-col items-center justify-center gap-4 rounded-panel border border-dashed border-border-subtle p-6 text-center">
      <entry.icon className={entry.color} size={32} />
      <h2 className="text-2xl font-bold">{t(entry.label)}</h2>
      <p className="text-sm text-ink-secondary">{t(entry.shortDescription)}. {t('Drop an image here or paste from your clipboard.')}</p>
      <Dropzone className="inline-flex bg-surface-1">{t('Choose image')}</Dropzone>
      {(page === 'inspector' || page === 'forensics') && <PhotoButton id={page}/>}
      {(page === 'ai' || page === 'forensics') && <GuideButton ai={page === 'ai'} />}
    </section> : <div className="flex min-w-0 flex-col items-start gap-4 lg:flex-row">
      <div data-layers={layers} className="w-full min-w-0 lg:sticky lg:top-4 xl:top-20 lg:flex-1">
        {canCompare && page!=='forensics' && <button type="button"
          className="mb-2 rounded-control border border-border-subtle bg-surface-1 px-3 py-2 text-sm font-semibold hover:bg-surface-2"
          onClick={()=>{useCompareRequest.setState(true);navigate('forensics');}}>{t('Compare / A/B Diff')} →</button>}
        <div ref={setHost} className="peer empty:hidden" />
        <div className="peer-[:not(:empty)]:hidden"><CanvasViewport overlayRef={setOverlay} /></div>
      </div>
      <aside className="flex w-full flex-col gap-4 lg:w-[clamp(460px,36vw,560px)] lg:shrink-0">
        <ViewerHost.Provider value={host}><StageOverlay.Provider value={overlay}><Suspense fallback={<p role="status">{t('Loading tool…')}</p>}>{children}</Suspense></StageOverlay.Provider></ViewerHost.Provider>
      </aside>
    </div>}
  </main>;
}
