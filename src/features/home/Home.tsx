import { Downloads } from './Downloads';
import { isNative } from '../../lib/nativeBridge';
import { useLanguage } from '../../i18n';
import { ImageUp, ShieldCheck } from 'lucide-react';
import { PhotoButton } from '../../components/common/PhotoButton';
import { Dropzone } from '../../components/common/Dropzone';
import { VisualGuide } from '../../components/common/VisualGuide';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import { Showcase } from './Showcase';
import { Demos } from './Demos';
import { FeatureGuide } from '../../components/common/FeatureGuide';

function Privacy() {
  const { t } = useLanguage();
  const navigate = useWorkspaceStore(s => s.navigate);
  return <section className="space-y-6 rounded-panel bg-matrix p-6 text-white lg:p-9">
    <h2 className="text-3xl font-bold tracking-tight">{t('Where do your pixels go?')}</h2>
    <div className="grid gap-5 md:grid-cols-2">
      <div className="border-s-2 border-white/40 ps-4">
        <h3 className="font-semibold">{t('Cloud photo tools')}</h3>
        <p className="mt-2 font-mono text-sm text-white/80">{t('Upload → Server → Possible logs')}</p>
      </div>
      <div className="border-s-2 border-accent ps-4">
        <h3 className="font-semibold">Vajrapix</h3>
        <p className="mt-2 font-mono text-sm text-signal">{t('Local RAM / WebAssembly / WebGPU → Never leaves device')}</p>
      </div>
    </div>
    <p className="max-w-3xl text-sm text-white/85">{t(isNative() ? 'native.models' : 'Optional AI models download on demand. Your photo stays in this browser.')}</p>
    <div className="flex flex-wrap justify-between gap-4 border-t border-white/25 pt-4 text-sm">
      <details className="max-w-xl"><summary className="cursor-pointer font-bold">{t('Verify in DevTools')}</summary>
        <p className="mt-3">{t('Open Network, clear the log and drop a photo. Inspect request payloads for uploads. You may see local app files loading. Switch Network to Offline after setup and try again.')}</p>
      </details>
      <a className="font-semibold text-signal underline" href="/privacy" onClick={e => {
        if (!e.ctrlKey && !e.metaKey && !e.shiftKey) { e.preventDefault(); navigate('privacy'); }
      }}>{t('Explore privacy architecture →')}</a>
    </div>
  </section>;
}

export default function Home() {
  const { t } = useLanguage();
  return <div className="space-y-12 pb-8 lg:space-y-16">
    <section className="home-hero grid items-center gap-6 pt-4 lg:grid-cols-[1.12fr_1fr] lg:pt-8">
      <div className="space-y-5">
        <p className="flex items-center gap-2 font-mono text-xs font-semibold tracking-wider uppercase">
          <ShieldCheck size={18}/> {t('Local image lab')}
        </p>
        <h1 className="text-[clamp(2.6rem,5vw,5rem)] text-balance leading-[1.1] font-bold tracking-[-0.055em]">{t('See what your photos reveal.')}</h1>
        <p className="max-w-lg text-base text-ink-secondary">{t('Trace edits, remove private details and lock the original before you share a copy.')}</p>
        <p className="font-mono text-xs font-semibold">{t(isNative() ? 'native.local' : '0 bytes uploaded · Runs in your browser · Works offline')}</p>
        <Downloads />
      </div>
      <div className="specimen flex flex-col items-center gap-4 rounded-panel border border-dashed border-ink-muted px-4 py-8 text-center">
        <ImageUp size={34} strokeWidth={1.5}/>
        <div><h2 className="text-2xl font-bold tracking-tight">{t('Drop an image here')}</h2>
          <p className="mt-2 text-sm text-ink-secondary">{t('or paste with Ctrl / ⌘ + V')}</p></div>
        <div className="flex flex-wrap justify-center gap-2"><Dropzone className="bg-accent text-accent-ink hover:bg-accent-hover"/></div>
      </div>
    </section>
    <section className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-t border-border-ink pt-5">
        <h2 className="text-3xl font-bold tracking-tight">{t('The workbench')}</h2>
        <div className="flex flex-wrap items-center gap-2"><span className="font-mono text-xs">{t('QUICK TRY')}</span>
          <PhotoButton id="inspector" pill/><PhotoButton id="sanitizer" pill/><PhotoButton id="forensics" pill/>
        </div>
      </div>
      <Showcase />
    </section>
    <Demos />
    <Privacy />
    <VisualGuide />
    <FeatureGuide />
  </div>;
}
