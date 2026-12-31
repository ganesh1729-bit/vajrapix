import { useLanguage } from '../../i18n';
import { RedactPanel } from './RedactPanel';
import { Eraser, Loader2 } from 'lucide-react';
import { useState } from 'react';
import { useLiveExport } from '../../components/common/useLiveExport';
import { PanelCard } from '../../components/common/PanelCard';
import { getPresetById } from '../../core/sanitizer/presets';
import type { PresetId, SanitizeOptions } from '../../types/image';
import { downloadBlob, formatBytes } from '../../utils/format';
import { CleanProofReport } from './CleanProofReport';
import { PresetSelector } from './PresetSelector';

import { ActionButton } from '../../components/common/ActionButton';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';

export function SanitizerView() {
  const { label: translate } = useLanguage();
  const report = useWorkspaceStore(s => s.redaction);
  const clear = useWorkspaceStore(s => s.clearProcessedOutput);
  const loading = useWorkspaceStore(s => s.isLoading);
  const [editing, toggle] = useState(!!report);
  return <div className="space-y-3">
    <div className="grid grid-cols-2 gap-2">
      {['Sanitize','Redact Pixels'].map((label,i) => <ActionButton disabled={loading} key={label}
        variant={editing === !!i ? 'primary' : 'secondary'}
        onClick={() => { if (editing !== !!i) { clear(); toggle(!!i); } }}>{translate(label)}</ActionButton>)}
    </div>
    {editing ? <RedactPanel /> : <CleanPanel />}
  </div>;
}

function CleanPanel() {
  const { t } = useLanguage();
  const mime = useWorkspaceStore(s => s.inspectResult?.metadata.format === 'png' ? 'image/png' : s.mimeType);
  const [selectedPresetId, setSelectedPresetId] = useState<PresetId | 'custom'>('standard-clean');
  const [options, setOptions] = useState<SanitizeOptions>(
    () => getPresetById('standard-clean', mime).options
  );
  const [scrubFilename, setScrubFilename] = useState(true);
  const { output, running, filename: downloadName } = useLiveExport(options, scrubFilename);
  const handleSelectPreset = (id: PresetId) => {
    if (selectedPresetId === id) return;
    setSelectedPresetId(id);
    setOptions({ ...getPresetById(id, mime).options });
  };

  const handleChangeOptions = (next: SanitizeOptions) => {
    setSelectedPresetId('custom');
    setOptions(next);
  };


  return (
    <div className="flex flex-col gap-4">
      <PanelCard padding="md" className="flex flex-col gap-4">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex h-9 w-9 items-center justify-center rounded-control border border-border-ink bg-surface-2 text-ink-primary">
            <Eraser className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <h2 className="text-base font-semibold tracking-tight text-ink-primary">
              {t('Verified Sanitizer')}
            </h2>
            <p className="text-xs text-ink-secondary">
              {t('Remove embedded metadata. Visible details and hidden pixel messages may remain.')}
            </p>
          </div>
        </div>

        <fieldset>
          <PresetSelector sourceMime={mime}
            selectedPresetId={selectedPresetId}
            options={options}
            scrubFilename={scrubFilename}
            onSelectPreset={handleSelectPreset}
            onChangeOptions={handleChangeOptions}
            onToggleScrubFilename={setScrubFilename}
          />
        </fieldset>

        <p role="status" className="flex items-center gap-2 text-sm font-mono">
          {running ? <><Loader2 className="size-4 animate-spin" /> {t('Verifying…')}</> :
            output ? 'Output · ' + formatBytes(output.blob.size) : t('Check export settings')}
        </p>
      </PanelCard>

      {output?.report && (
        <CleanProofReport
          result={output.report.result}
          proof={output.report.proof}
          durationMs={output.durationMs}
          downloadName={downloadName}
          onDownload={() => downloadBlob(output.blob, downloadName)}
        />
      )}
    </div>
  );
}
