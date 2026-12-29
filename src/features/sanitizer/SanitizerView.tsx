import { Eraser, Loader2 } from 'lucide-react';
import { useState } from 'react';
import { useLiveExport } from '../../components/common/useLiveExport';
import { PanelCard } from '../../components/common/PanelCard';
import { getPresetById } from '../../core/sanitizer/presets';
import type { PresetId, SanitizeOptions } from '../../types/image';
import { downloadBlob, formatBytes } from '../../utils/format';
import { CleanProofReport } from './CleanProofReport';
import { PresetSelector } from './PresetSelector';

export function SanitizerView() {
  const [selectedPresetId, setSelectedPresetId] = useState<PresetId | 'custom'>('whatsapp-doc');
  const [options, setOptions] = useState<SanitizeOptions>(
    () => getPresetById('whatsapp-doc').options
  );
  const [scrubFilename, setScrubFilename] = useState(true);
  const { output, running, filename: downloadName } = useLiveExport(options, scrubFilename);
  const handleSelectPreset = (id: PresetId) => {
    if (selectedPresetId === id) return;
    setSelectedPresetId(id);
    setOptions({ ...getPresetById(id).options });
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
              Verified Sanitizer
            </h2>
            <p className="text-xs text-ink-secondary">
              Remove embedded metadata. Visible details and hidden pixel messages may remain.
            </p>
          </div>
        </div>

        <fieldset>
          <PresetSelector
            selectedPresetId={selectedPresetId}
            options={options}
            scrubFilename={scrubFilename}
            onSelectPreset={handleSelectPreset}
            onChangeOptions={handleChangeOptions}
            onToggleScrubFilename={setScrubFilename}
          />
        </fieldset>

        <p role="status" className="flex items-center gap-2 text-sm font-mono">
          {running ? <><Loader2 className="size-4 animate-spin" /> Verifying…</> :
            output ? 'Output · ' + formatBytes(output.blob.size) : 'Check export settings'}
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
