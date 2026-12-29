import { Download } from 'lucide-react';
import { ActionButton } from '../../components/common/ActionButton';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import { copyTextToClipboard, downloadBlob, stripFileExtension } from '../../utils/format';
import { BinaryChunksPanel } from './BinaryChunksPanel';
import { buildForensicReportJson } from './detectiveHelpers';
import { LeakedThumbnailBox } from './LeakedThumbnailBox';
import { MetadataTable } from './MetadataTable';
import { RiskSummaryCard } from './RiskSummaryCard';

export function InspectorView() {
  const report = useWorkspaceStore(s => s.inspectResult);
  const source = useWorkspaceStore(s => s.originalBuffer);
  const setActiveTab = useWorkspaceStore(s => s.setActiveTab);
  const toast = useWorkspaceStore(s => s.showToast);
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
      <RiskSummaryCard report={report} onStripClick={() => setActiveTab('sanitizer')} />
      {report.metadata.thumbnail && <LeakedThumbnailBox thumbnail={report.metadata.thumbnail} ratio={report.stats && report.stats.width / report.stats.height} />}
      <section className="terminal space-y-2">
        <h2 className="font-bold text-signal">Optical metadata</h2>
        {optics.length ? <dl className="grid grid-cols-2 gap-2">
          {optics.map(([label,value]) => <div key={label}><dt>{label}</dt>
            <dd className="break-words text-value">{value}</dd></div>)}
        </dl> : <p>No lens or exposure tags found. Exports often omit camera settings.</p>}
      </section>
      <BinaryChunksPanel report={report} />
      <MetadataTable metadata={report.metadata} source={source} />
      <div className="flex flex-wrap items-center gap-2">
        <ActionButton icon={<Download size={16} />} onClick={exportReport}>Export JSON report</ActionButton>
        <ActionButton onClick={async () => {
          const ok = await copyTextToClipboard(buildForensicReportJson(report));
          toast(ok ? 'Copied forensic report' : 'Clipboard unavailable. Download the report instead.', ok ? 'success' : 'danger');
        }}>Copy JSON</ActionButton>
        <p className="text-xs text-ink-secondary">The report includes the filename and sensitive metadata.</p>
      </div>
    </>
  );
}
