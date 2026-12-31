import { useLanguage } from '../../i18n';
import { CaseExport } from '../../components/layout/CaseExport';
import { lazy, useEffect, useState } from 'react';
import { useAiStore } from '../../store/useAiStore';
import { aiAppendix } from '../../store/inspection';
import { imageEngine } from '../../workers/workerClient';
import type { ProvenanceGraphReport } from '../../types/v3';
import { Download } from 'lucide-react';
import { ActionButton } from '../../components/common/ActionButton';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import { copyTextToClipboard, downloadBlob, stripFileExtension } from '../../utils/format';
import { BinaryChunksPanel } from './BinaryChunksPanel';
import { buildForensicReportJson } from './detectiveHelpers';
import { LeakedThumbnailBox } from './LeakedThumbnailBox';
import { MetadataTable } from './MetadataTable';
import { RiskSummaryCard } from './RiskSummaryCard';

const EvidenceGraph = lazy(() => import('./EvidenceGraph').then(m => ({ default: m.EvidenceGraph })));
const AiDetection = lazy(() => import('./AiDetection').then(m => ({ default: m.AiDetection })));

export function InspectorView() {
  const { t } = useLanguage();
  const original = useWorkspaceStore(s => s.inspectResult);
  const ai = useAiStore(s => s.aiDetectionResult);
  const page = useWorkspaceStore(s => s.page);
  const navigate = useWorkspaceStore(s => s.navigate);
  const mode = page === 'ai' ? 'AI Detection' : page === 'graph' ? 'Graph & Map' : 'Overview';
  const report = original?.summary && ai ? { ...original, summary: { ...original.summary,
    paragraphs: [...original.summary.paragraphs, aiAppendix(ai)] } } : original;
  const source = useWorkspaceStore(s => s.originalBuffer);
  const setActiveTab = useWorkspaceStore(s => s.setActiveTab);
  const toast = useWorkspaceStore(s => s.showToast);
  const [statsError, setStatsError] = useState(false);
  useEffect(() => {
    if (mode !== 'Overview' || !source || !original || original.stats) return;
    let live = true;
    setStatsError(false);
    const timer = setTimeout(() => {
      void imageEngine.measurePixels(source).then(stats => {
        if (live && useWorkspaceStore.getState().inspectResult === original)
          useWorkspaceStore.setState({ inspectResult: { ...original, stats } });
      }, () => { if (live) setStatsError(true); });
    }, 150);
    return () => { live = false; clearTimeout(timer); };
  }, [mode, original, source]);
  if (!report || !source) return null;

  const optics = Object.entries({
    'Focal length (mm)': report.optical.focalLengthMm,
    '35 mm equivalent (mm)': report.optical.focalLength35mm,
    'Estimated crop (×)': report.optical.estimatedCropFactor?.toFixed(2),
    'Digital zoom (×)': report.optical.digitalZoomRatio,
    Lens: report.optical.lensModel, 'Aperture (f/)': report.optical.aperture,
    'Shutter (s)': report.optical.exposureTime, ISO: report.optical.iso,
    Depth: report.optical.depthMapSource === 'gdepth-xmp' ? 'Android GDepth marker'
      : report.optical.hasEmbeddedDepthMap ? 'Apple Portrait marker' : undefined,
  }).filter(([,value]) => value != null && value !== '');

  function exportReport() {
    if (!report) return;
    const json = buildForensicReportJson(report);
    downloadBlob(new Blob([json], { type: 'application/json' }),
      (stripFileExtension(report.filename) || 'image') + '-forensics.json');
  }

  return (
    <>
      <div className="grid w-full grid-cols-[0.9fr_1.1fr_1.1fr] gap-1" role="group" aria-label="Inspector mode">
        {(['Overview', 'AI Detection', 'Graph & Map'] as const).map(label => <button key={label} type="button"
          aria-pressed={mode === label} onClick={() => navigate(label === 'Overview' ? 'inspector' : label === 'AI Detection' ? 'ai' : 'graph')}
          className={'min-h-11 min-w-0 cursor-pointer rounded-full border px-1 text-[11px] font-semibold sm:text-sm ' +
            (mode === label ? 'border-border-ink bg-accent text-accent-ink' : label === 'AI Detection' ?
              'border-accent bg-accent-soft font-bold text-ink-primary' : 'border-border-subtle bg-surface-1 hover:bg-surface-2')}>
          {label === 'AI Detection' && <span aria-hidden="true" className="mr-1 hidden sm:inline">✦</span>}{t(label)}
        </button>)}
      </div>
      <CaseExport />
      {mode === 'Graph & Map' ? <GraphPanel /> : mode === 'AI Detection' ? <AiDetection result={ai} /> : <>
      <RiskSummaryCard report={report} onStripClick={() => setActiveTab('sanitizer')} />
      {report.metadata.thumbnail && <LeakedThumbnailBox thumbnail={report.metadata.thumbnail} ratio={report.stats && report.stats.width / report.stats.height} />}
      {optics.length > 0 && <section className="terminal space-y-2">
        <h2 className="font-bold text-signal">{t('Optical metadata')}</h2>
        <dl className="grid grid-cols-2 gap-2">
          {optics.map(([label,value]) => <div key={label}><dt>{label}</dt>
            <dd className="break-words text-value">{value}</dd></div>)}
        </dl>
      </section>}
      {!report.stats && <p role="status" className="text-xs">{statsError ? 'Histogram unavailable. Try reopening a smaller image.' : 'Measuring pixels locally…'}</p>}
      <BinaryChunksPanel report={report} />
      <MetadataTable metadata={report.metadata} source={source} />
      <div className="flex flex-wrap items-center gap-2">
        <ActionButton icon={<Download size={16} />} onClick={exportReport}>{t('Export JSON report')}</ActionButton>
        <ActionButton onClick={async () => {
          const ok = await copyTextToClipboard(buildForensicReportJson(report));
          toast(ok ? 'Copied forensic report' : 'Clipboard unavailable. Download the report instead.', ok ? 'success' : 'danger');
        }}>{t('Copy JSON')}</ActionButton>
        <p className="text-xs text-ink-secondary">The report includes the filename and sensitive metadata.</p>
      </div>
      </>}
    </>
  );
}

function GraphPanel() {
  const source = useWorkspaceStore(s => s.originalBuffer);
  const report = useWorkspaceStore(s => s.inspectResult);
  const ai = useAiStore(s => s.aiDetectionResult);
  const [result, show] = useState<ProvenanceGraphReport | string>();
  useEffect(() => {
    if (!source || !report) return;
    let active = true;
    show(undefined);
    void imageEngine.buildProvenanceGraph(source, report, ai).then(
      data => { if (active) show(data); },
      () => { if (active) show('Unable to reconstruct this file. Reopen Graph & Map to retry.'); });
    return () => { active = false; };
  }, [source, report, ai]);
  if (!result || typeof result === 'string') return <p role="status">{result || 'Tracing file evidence…'}</p>;
  return <EvidenceGraph report={result} />;
}
