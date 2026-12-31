import { useLanguage } from '../../i18n';
import { GuideButton } from '../../components/common/VisualGuide';
import { useCompareRequest } from '../../components/layout/caseState';
import { CaseExport } from '../../components/layout/CaseExport';
import { CompareDiffPanel } from './CompareDiffPanel';
import { Depth } from './AiForensics';
import { GuidedLab } from './GuidedLab';
import type { Layer } from '../../core/forensics/triage';
import { DistancePanel } from './DistancePanel';
import { SharePhoto } from '../../components/common/SharePhoto';
import { Download, RotateCcw, ScanEye, Loader2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { ActionButton } from '../../components/common/ActionButton';
import { PanelCard } from '../../components/common/PanelCard';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import type { ForensicParams } from '../../types/forensics';
import {
  downloadBlob,
  stripFileExtension,
} from '../../utils/format';
import { imageEngine, terminateImageWorker } from '../../workers/workerClient';
import { FilterControls } from './FilterControls';
import { ForensicPresets, type ForensicPreset } from './ForensicPresets';


export function ForensicsView() {
  const { label: translate } = useLanguage();
  const [tab, toggle] = useState(() => useCompareRequest.getState() ? 4 : 0);
  useEffect(()=>{useCompareRequest.setState(false);},[]);
  const { isLoading, clearProcessedOutput, navigate, previewUrl, revision } = useWorkspaceStore();
  return <div className="space-y-3">
    <div className="flex flex-wrap gap-2 pb-1">
      {['Filters','Distance Estimator','AI Detection','AI Depth','Compare / A/B Diff'].map((label,i) => <ActionButton key={label} size="sm" className="max-w-full whitespace-normal" disabled={isLoading}
        variant={tab === i ? 'primary' : 'secondary'}
        onClick={() => {
          if (i === 2) {
            navigate('ai');
          } else if (tab !== i) { clearProcessedOutput(); toggle(i); }
        }}>{translate(label) + (i === 2 ? ' ↗' : '')}</ActionButton>)}
    </div>
    <CaseExport />
    {tab === 4 ? <CompareDiffPanel key={previewUrl}/> : tab === 0 ? <Filters key={previewUrl + ':' + revision} /> : tab === 1 ? <DistancePanel /> : <Depth send={() => toggle(1)} />}
  </div>;
}

function Filters() {
  const { t } = useLanguage();
  const [layer, setLayer] = useState<Layer | null>(null);
  const name = useWorkspaceStore((s) => s.name);
  const ensureRawPixels = useWorkspaceStore((s) => s.ensureRawPixels);
  const setProcessedOutput = useWorkspaceStore((s) => s.setProcessedOutput);
  const clearProcessedOutput = useWorkspaceStore((s) => s.clearProcessedOutput);
  const setLoading = useWorkspaceStore((s) => s.setLoading);
  const setError = useWorkspaceStore((s) => s.setError);
  const showToast = useWorkspaceStore((s) => s.showToast);

  const [params, setParams] = useState<ForensicParams>({
    mode: 'bitplane',
    bit: 0,
    channel: 'rgb',
  });
  const [activePresetId, setActivePresetId] = useState<string | null>(null);
  const [hasApplied, setHasApplied] = useState(false);
  const [running, setRunning] = useState(false);
  const [lastNote, setLastNote] = useState<string>('');
  const [lastDurationMs, setLastDurationMs] = useState<number | null>(null);
  const [snapshotBlob, setSnapshotBlob] = useState<Blob | null>(null);

  // Keep at most one worker operation and one replacement request.
  const sequence = useRef(0);
  const pending = useRef<(() => Promise<void>) | null>(null);
  const busy = useRef(false);
  const timer = useRef<number | undefined>(undefined);
  const revision = useWorkspaceStore((s) => s.revision);
  const source = useWorkspaceStore((s) => s.originalBuffer);

  useEffect(() => () => {
    sequence.current++;
    window.clearTimeout(timer.current);
    pending.current = null;
  }, []);

  const drain = async () => {
    if (busy.current) return;
    busy.current = true;
    try {
      while (pending.current) {
        const run = pending.current;
        pending.current = null;
        await run();
      }
    } finally {
      busy.current = false;
    }
  };

  const invalidate = () => {
    if (busy.current && useWorkspaceStore.getState().rawPixels) terminateImageWorker();
    sequence.current++;
    window.clearTimeout(timer.current);
    pending.current = null;
    setLastNote('');
    setLastDurationMs(null);
    setSnapshotBlob(null);
    setError(null);
  };

  const schedule = (next: ForensicParams, delay = 0) => {
    setLayer(null);
    invalidate();
    setParams(next);
    setHasApplied(true);
    setRunning(true);
    const ticket = sequence.current;
    const current = () => {
      const state = useWorkspaceStore.getState();
      return ticket === sequence.current && state.activeTab === 'forensics' &&
        state.originalBuffer === source && state.revision === revision;
    };
    const status = `Running ${next.mode.toUpperCase()}…`;
    setLoading(true, status);
    timer.current = window.setTimeout(() => {
      pending.current = async () => {
        if (!current()) return;
        try {
          const pixels = await ensureRawPixels();
          if (!pixels || !current()) return;
          setLoading(true, status);
          const res = await imageEngine.runForensics(pixels, next);
          if (!current()) return;
          const bytes = await imageEngine.encodePixelsToImage(res.pixels, 'image/png');
          if (!current()) return;

          const blob = new Blob([bytes], { type: 'image/png' });
          setProcessedOutput(blob, {
            filename: stripFileExtension(name) + '-forensics-' + res.mode + '.png',
            label: res.mode.toUpperCase(),
            comparable: res.mode !== 'fft',
            width: res.pixels.width,
            height: res.pixels.height,
            durationMs: res.durationMs,
            mimeType: blob.type,
            sizeBytes: blob.size,
          });
          setSnapshotBlob(blob);
          setLastNote(res.note ?? res.mode.toUpperCase());
          setLastDurationMs(res.durationMs);
        } catch (err) {
          if (!current()) return;
          clearProcessedOutput();
          setError(err instanceof Error ? err.message : 'Forensic filter execution failed.');
        } finally {
          if (current()) {
            if (!useWorkspaceStore.getState().rawPixels) clearProcessedOutput();
            setRunning(false);
            setLoading(false);
          }
        }
      };
      void drain();
    }, delay);
  };

  const handleSelectPreset = (preset: ForensicPreset) => {
    setActivePresetId(preset.id);
    schedule(preset.params);
  };

  const handleManualChange = (next: ForensicParams) => {
    setActivePresetId(null);
    schedule(next, 120);
  };

  const handleReset = () => {
    setLayer(null);
    invalidate();
    setHasApplied(false);
    setActivePresetId(null);
    setRunning(false);
    if (running) setLoading(false);
    clearProcessedOutput();
  };

  const handleExportSnapshot = () => {
    if (!snapshotBlob) return;
    const base = stripFileExtension(name) || 'image';
    downloadBlob(snapshotBlob, `${base}-forensics-${params.mode}.png`);
    showToast('Exported forensic PNG snapshot', 'success');
  };

  return (
    <div className="flex flex-col gap-4">
      <GuideButton />
      <GuidedLab layer={layer} manual={hasApplied ? params.mode : 'Original'}
        select={next => { if (hasApplied) handleReset(); setLayer(next); }}
        tune={gain => handleManualChange({mode:'ela', quality:0.9, gain})}/>
      <PanelCard padding="md" className="flex flex-col gap-4">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-control border border-border-ink bg-surface-2 text-ink-primary">
              <ScanEye className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-base font-semibold tracking-tight text-ink-primary">
                {t('Forensics Lab')}
              </h2>
              <p className="text-xs text-ink-secondary">
                Explore pixel values, frequency patterns and compression artifacts.
              </p>
            </div>
          </div>

          {lastDurationMs !== null && (
            <span className="tabular-mono rounded-control border border-accent bg-accent-soft px-2 py-0.5 text-[11px] font-semibold text-ink-primary">
              {lastDurationMs} ms
            </span>
          )}
        </div>

        <ForensicPresets activePresetId={activePresetId} onSelect={handleSelectPreset} />

        <FilterControls params={params} onChange={handleManualChange} />
        {(!hasApplied || layer) && <ActionButton size="sm" onClick={() => schedule(params)}>
          Apply {params.mode.toUpperCase()}
        </ActionButton>}

        {running && (
          <div className="flex items-center gap-2 text-sm" role="status">
            <Loader2 className="size-4 animate-spin" /> Processing {params.mode.toUpperCase()}…
          </div>
        )}

        {lastNote && (
          <p className="terminal" role="status">
            <span className="text-signal">[FILTER]</span> {lastNote}
          </p>
        )}

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <ActionButton
            variant="secondary"
            size="sm"
            className="flex-1"
            disabled={!hasApplied && !layer}
            icon={<RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />}
            onClick={handleReset}
          >
            {t('Reset to Original')}
          </ActionButton>
          <ActionButton
            variant="secondary"
            size="sm"
            className="flex-1"
            disabled={!snapshotBlob}
            icon={<Download className="h-3.5 w-3.5" aria-hidden="true" />}
            onClick={handleExportSnapshot}
          >
            {t('Export PNG snapshot')}
          </ActionButton>
          <SharePhoto requireOutput disabled={!snapshotBlob} />
        </div>
      </PanelCard>
    </div>
  );
}
