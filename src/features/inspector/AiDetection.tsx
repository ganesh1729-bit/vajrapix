import { useLanguage } from '../../i18n';
import { GuideButton } from '../../components/common/VisualGuide';
import { useEvidence } from '../../components/layout/caseState';
import { Credentials } from './Credentials';
import { useAiStore, chosen, MODEL_PRESETS, cacheKey } from '../../store/useAiStore';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import { AiRun } from '../../components/common/AiRun';
import { ModelTrigger, modelSize } from '../../components/common/AiModelsDrawer';
import { PanelCard } from '../../components/common/PanelCard';
import type { AiDetectionResult } from '../../types/v3';
import { AiGauge } from './AiGauge';

const presets = MODEL_PRESETS.filter(m => m.task === 'ai-detect');
const percent = (n: number) => (n * 100).toFixed(1) + '%';

function Provenance({ result }: { result?: AiDetectionResult }) {
  const { t } = useLanguage();
  const report = useWorkspaceStore(s => s.inspectResult);
  const dimensions = useWorkspaceStore(s => s.dimensions);
  const {c2pa}=useEvidence();
  const signals = result?.deterministicSignals ?? report?.signals ?? [];
  const bpp = result?.bitsPerPixel ?? (report && dimensions ?
    report.metadata.fileSizeBytes * 8 / (dimensions.width * dimensions.height) : undefined);
  return <section className="space-y-2">
    <h3 className="font-semibold">{t('1 · File & Metadata Provenance')}</h3>
    <div className="terminal space-y-2">
      <p className="text-signal">{t('Metadata scan · 0 MB downloaded')}</p>
      {signals.map(s => <div key={s.label}><strong className="text-value">{s.label} · {s.indicates}</strong>
        <p>{s.detail}</p></div>)}
      {!signals.length && <p>No camera EXIF, credential or AI software clues found. Sharing apps may have stripped these records.</p>}
      {report?.evidence.aiMarkers.filter(m=>!c2pa || !m.includes('C2PA')).map((marker,i) => <p key={i}>{marker}</p>)}
      {bpp !== undefined && bpp < 0.45 &&
        <p className="text-caution">Low bitrate · {bpp.toFixed(3)} bits/pixel. Heavy compression may erase detail or mimic AI artifacts.</p>}
    </div>
  </section>;
}

function Breakdown({ result }: { result?: AiDetectionResult }) {
  const { t } = useLanguage();
  const saved = useAiStore(s => s.saved);
  const name = saved.find(m => m.id === result?.modelId)?.name ?? presets.find(m => m.modelId === result?.modelId)?.name;
  return <section className="space-y-2">
    <h3 className="font-semibold">{t('2 · Visual Classifier Breakdown')}</h3>
    {!result ? <p className="text-xs text-ink-secondary">Run a local check to analyze the full frame. Images wider and taller than 512 px also get a native center crop.</p> : <>
      <p className="font-mono text-xs">{name ?? result.modelId} · <span className="rounded-control bg-surface-2 px-1.5 py-0.5 font-semibold">{result.backend === 'webgpu' ?
        'WebGPU' : 'WASM'}</span> · {Math.round(result.durationMs)} ms</p>
      <dl className="grid grid-cols-2 gap-2">
        <div className="rounded-control bg-surface-2 p-3"><dt className="text-xs">{t('Global frame')}</dt>
          <dd className="font-mono text-lg">{result.globalScore == null ? '—' : percent(result.globalScore)}</dd></div>
        <div className="rounded-control bg-surface-2 p-3"><dt className="text-xs">1:1 {t('Center crop')} {result.cropSize && `· ${result.cropSize}×${result.cropSize}`}</dt>
          <dd className="font-mono text-lg">{result.cropScore == null ? 'Skipped' : percent(result.cropScore)}</dd></div>
      </dl>
      <p className="text-xs">{result.modelId.startsWith('onnx:') ? t('Global frame') : result.cropScore == null ? 'Only images wider and taller than 512 px get a crop.' :
        'Visual score uses 60% full frame and 40% center crop.'} File clues can adjust the final estimate.</p>
      {result.caveats.filter(line => !line.startsWith('Low bitrate')).map(text =>
        <p key={text} className="text-xs text-ink-secondary">{text}</p>)}
    </>}
  </section>;
}

export function AiDetection({ result }: { result?: AiDetectionResult }) {
  const { t, label: translate } = useLanguage();
  const { modelPreferences, choose, busy, modelCacheStatus, local, saved } = useAiStore();
  const current = chosen(modelPreferences, 'ai-detect');
  return <PanelCard className="space-y-4 text-sm [overflow-wrap:anywhere]">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="text-base font-bold">{t('AI Detection')}</h2>
      <GuideButton ai />
      <ModelTrigger label={t('AI Models')} />
    </div>
    {result && <div aria-live="polite">
      {result.modelId !== (local?.id ?? current.modelId) && <p className="text-center text-xs">Previous scan · Run again to use {current.name}</p>}
      <AiGauge probability={result.aiProbability} />
    </div>}
    <Provenance result={result} /><Credentials />
    <Breakdown result={result} />
    <section className="space-y-2">
      <h3 className="font-semibold">{t('3 · Switch Model')}</h3>
      <div className="grid gap-2 sm:grid-cols-3">
        {presets.map(m => <button key={m.id} type="button" disabled={!!busy} aria-pressed={!local && current.id === m.id}
          className="flex min-w-0 cursor-pointer flex-col gap-2 rounded-control border border-border-subtle p-2.5 text-start hover:bg-surface-2 aria-pressed:border-accent aria-pressed:bg-accent-soft disabled:opacity-60"
          onClick={() => choose(m)}>
          <strong className="block text-xs">{m.name}</strong>
          <span className="block text-xs">{m.focus && translate(m.focus)}</span>
          <span className="block font-mono text-[11px] text-ink-secondary">{m.license} · {modelSize(m)}
            {modelCacheStatus[cacheKey(m)]?.cached && ' · ' + t('Cached')}</span>
        </button>)}
      </div>
      <div className="flex flex-wrap gap-2">
        <ModelTrigger label={t('onnx.title')} />
        {saved.map(m => <button key={m.id} disabled={!!busy} aria-pressed={local?.id === m.id}
          className="rounded-control border p-2 aria-pressed:bg-accent-soft"
          onClick={() => useAiStore.setState({ local: m, error: undefined, retry: undefined })}>{m.name}</button>)}
      </div>
      <p className="text-xs"><b>Local AI Classifier · {local?.name ?? current.name}</b> · {local?.spec ?? modelSize(current)}</p>
      <AiRun task="ai-detect" />
    </section>
  </PanelCard>;
}
