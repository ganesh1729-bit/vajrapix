import { Eraser, Sparkles } from 'lucide-react';
import { useState } from 'react';
import { ActionButton } from '../../components/common/ActionButton';
import { PanelCard } from '../../components/common/PanelCard';
import { getPresetById } from '../../core/sanitizer/presets';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import type {
  CleanProofReport as CleanProofData,
  PresetId,
  SanitizeOptions,
  SanitizeResult,
} from '../../types/image';
import {
  downloadBlob,
  extensionForMime,
  generateSafeFilename,
  stripFileExtension,
} from '../../utils/format';
import { imageEngine } from '../../workers/workerClient';
import { CleanProofReport } from './CleanProofReport';
import { PresetSelector } from './PresetSelector';

interface SanitizeOutput {
  result: SanitizeResult;
  proof: CleanProofData;
  durationMs: number;
  downloadName: string;
}

export function SanitizerView() {
  const originalBuffer = useWorkspaceStore((s) => s.originalBuffer);
  const name = useWorkspaceStore((s) => s.name);
  const setProcessedOutput = useWorkspaceStore((s) => s.setProcessedOutput);
  const setLoading = useWorkspaceStore((s) => s.setLoading);
  const setError = useWorkspaceStore((s) => s.setError);
  const showToast = useWorkspaceStore((s) => s.showToast);

  const [selectedPresetId, setSelectedPresetId] = useState<PresetId | 'custom'>('whatsapp-doc');
  const [options, setOptions] = useState<SanitizeOptions>(
    () => getPresetById('whatsapp-doc').options
  );
  const [scrubFilename, setScrubFilename] = useState(true);
  const [running, setRunning] = useState(false);
  const [output, setOutput] = useState<SanitizeOutput | null>(null);

  const handleSelectPreset = (id: PresetId) => {
    setSelectedPresetId(id);
    setOptions({ ...getPresetById(id).options });
  };

  const handleChangeOptions = (next: SanitizeOptions) => {
    setSelectedPresetId('custom');
    setOptions(next);
  };

  const handleSanitize = async () => {
    if (!originalBuffer) return;
    setRunning(true);
    setError(null);
    setLoading(true, 'Stripping metadata & verifying…');
    const start = performance.now();

    try {
      const response = await imageEngine.sanitizeImage(originalBuffer, options);
      const durationMs = Number((performance.now() - start).toFixed(1));
      const ext = extensionForMime(response.result.mimeType);
      const downloadName = scrubFilename
        ? generateSafeFilename(ext)
        : `${stripFileExtension(name) || 'image'}_clean.${ext}`;

      const blob = new Blob([response.result.buffer], {
        type: response.result.mimeType,
      });

      setProcessedOutput(blob, {
        label: response.proof.isVerifiedClean ? 'Sanitized · Clean' : 'Sanitized Output',
        width: response.result.width,
        height: response.result.height,
        durationMs,
        mimeType: response.result.mimeType,
        sizeBytes: response.result.outputBytes,
      });

      setOutput({
        result: response.result,
        proof: response.proof,
        durationMs,
        downloadName,
      });

      showToast(
        response.proof.isVerifiedClean
          ? 'Verified clean — zero metadata remaining'
          : 'Sanitized with residual warnings',
        response.proof.isVerifiedClean ? 'success' : 'info'
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to sanitize image locally.'
      );
    } finally {
      setRunning(false);
      setLoading(false);
    }
  };

  const handleDownload = () => {
    if (!output) return;
    const blob = new Blob([output.result.buffer], { type: output.result.mimeType });
    downloadBlob(blob, output.downloadName);
    showToast(`Downloaded ${output.downloadName}`, 'success');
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
              Re-encodes raw pixels to erase 100% of binary headers
            </p>
          </div>
        </div>

        <PresetSelector
          selectedPresetId={selectedPresetId}
          options={options}
          scrubFilename={scrubFilename}
          onSelectPreset={handleSelectPreset}
          onChangeOptions={handleChangeOptions}
          onToggleScrubFilename={setScrubFilename}
        />

        <ActionButton
          variant="primary"
          size="lg"
          className="w-full"
          isLoading={running}
          icon={<Sparkles className="h-4 w-4" aria-hidden="true" />}
          onClick={() => void handleSanitize()}
        >
          Sanitize &amp; Verify Clean
        </ActionButton>
      </PanelCard>

      {output && (
        <CleanProofReport
          result={output.result}
          proof={output.proof}
          durationMs={output.durationMs}
          downloadName={output.downloadName}
          onDownload={handleDownload}
        />
      )}
    </div>
  );
}
