import { Loader2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { PanelCard } from '../../components/common/PanelCard';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import { downloadBlob, stripFileExtension } from '../../utils/format';
import { BinaryChunksPanel } from './BinaryChunksPanel';
import {
  analyzeFilenameLeaks,
  buildForensicReportJson,
  computeSha256Hex,
  inferProvenanceHint,
} from './detectiveHelpers';
import { GpsLeakCard, LeakedThumbnailBox } from './LeakedThumbnailBox';
import { MetadataTable } from './MetadataTable';
import { RiskSummaryCard } from './RiskSummaryCard';

export function InspectorView() {
  const name = useWorkspaceStore((s) => s.name);
  const mimeType = useWorkspaceStore((s) => s.mimeType);
  const dimensions = useWorkspaceStore((s) => s.dimensions);
  const originalBuffer = useWorkspaceStore((s) => s.originalBuffer);
  const inspectResult = useWorkspaceStore((s) => s.inspectResult);
  const setActiveTab = useWorkspaceStore((s) => s.setActiveTab);
  const showToast = useWorkspaceStore((s) => s.showToast);

  const [sha256, setSha256] = useState('');

  useEffect(() => {
    let active = true;
    setSha256('');
    if (!originalBuffer) return;

    computeSha256Hex(originalBuffer)
      .then((hex) => {
        if (active) setSha256(hex);
      })
      .catch(() => {
        if (active) setSha256('unavailable');
      });

    return () => {
      active = false;
    };
  }, [originalBuffer]);

  const filenameAnalysis = useMemo(() => analyzeFilenameLeaks(name), [name]);

  const provenance = useMemo(() => {
    if (!inspectResult) return null;
    return inferProvenanceHint(inspectResult.metadata, dimensions);
  }, [inspectResult, dimensions]);

  if (!inspectResult || !provenance) {
    return (
      <PanelCard padding="md" className="flex items-center gap-2.5 text-sm text-ink-secondary">
        <Loader2 className="h-4 w-4 animate-spin text-accent" aria-hidden="true" />
        <span>Scanning file headers locally…</span>
      </PanelCard>
    );
  }

  const handleExportJson = () => {
    const json = buildForensicReportJson({
      filename: name,
      mimeType,
      dimensions,
      sha256,
      metadata: inspectResult.metadata,
      risk: inspectResult.risk,
      filenameAnalysis,
      provenance,
    });
    const base = stripFileExtension(name) || 'image';
    downloadBlob(
      new Blob([json], { type: 'application/json' }),
      `${base}-forensics.json`
    );
    showToast('Exported forensic JSON report', 'success');
  };

  return (
    <div className="flex flex-col gap-4">
      <RiskSummaryCard
        metadata={inspectResult.metadata}
        risk={inspectResult.risk}
        filenameAnalysis={filenameAnalysis}
        provenance={provenance}
        sha256={sha256}
        onStripClick={() => setActiveTab('sanitizer')}
        onExportJson={handleExportJson}
      />

      <GpsLeakCard gps={inspectResult.metadata.gps} />

      {inspectResult.metadata.thumbnail && (
        <LeakedThumbnailBox thumbnail={inspectResult.metadata.thumbnail} />
      )}

      <MetadataTable entries={inspectResult.metadata.entries} />

      <BinaryChunksPanel chunks={inspectResult.metadata.binaryChunks} />
    </div>
  );
}
