import { Download, RotateCcw, ScanEye } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActionButton } from '../../components/common/ActionButton';
import { PanelCard } from '../../components/common/PanelCard';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import type { ForensicParams } from '../../types/forensics';
import {
  downloadBlob,
  rawPixelsToPngBlob,
  stripFileExtension,
} from '../../utils/format';
import { imageEngine } from '../../workers/workerClient';
import { FilterControls } from './FilterControls';
import { ForensicPresets, type ForensicPreset } from './ForensicPresets';

export function ForensicsView() {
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

  const runSeqRef = useRef(0);
  const timerRef = useRef<number | null>(null);

  const executeFilter = useCallback(
    async (targetParams: ForensicParams) => {
      const seq = ++runSeqRef.current;
      setRunning(true);
      setError(null);
      setLoading(true, `Running ${targetParams.mode.toUpperCase()}…`);

      try {
        const pixels = await ensureRawPixels();
        if (!pixels || seq !== runSeqRef.current) return;

        const res = await imageEngine.runForensics(pixels, targetParams);
        if (seq !== runSeqRef.current) return;

        const blob = await rawPixelsToPngBlob(res.pixels);
        if (seq !== runSeqRef.current) return;

        setSnapshotBlob(blob);
        setLastNote(res.note ?? res.mode.toUpperCase());
        setLastDurationMs(res.durationMs);
        setHasApplied(true);

        setProcessedOutput(blob, {
          label: `Forensics · ${res.note ?? res.mode.toUpperCase()}`,
          width: res.pixels.width,
          height: res.pixels.height,
          durationMs: res.durationMs,
          mimeType: 'image/png',
          sizeBytes: blob.size,
        });
      } catch (err) {
        if (seq !== runSeqRef.current) return;
        setError(
          err instanceof Error ? err.message : 'Forensic filter execution failed.'
        );
      } finally {
        if (seq === runSeqRef.current) {
          setRunning(false);
          setLoading(false);
        }
      }
    },
    [ensureRawPixels, setProcessedOutput, setLoading, setError]
  );

  // Debounce rapid slider drags by ~120ms so worker never queues stale frames
  useEffect(() => {
    if (!hasApplied) return;
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
    }
    timerRef.current = window.setTimeout(() => {
      void executeFilter(params);
    }, 120);

    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, [params, hasApplied, executeFilter]);

  const handleSelectPreset = (preset: ForensicPreset) => {
    setActivePresetId(preset.id);
    setParams(preset.params);
    setHasApplied(true);
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    void executeFilter(preset.params);
  };

  const handleManualChange = (next: ForensicParams) => {
    setActivePresetId(null);
    setParams(next);
    if (!hasApplied) {
      setHasApplied(true);
      void executeFilter(next);
    }
  };

  const handleReset = () => {
    runSeqRef.current += 1;
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    setHasApplied(false);
    setActivePresetId(null);
    setLastNote('');
    setLastDurationMs(null);
    setSnapshotBlob(null);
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
      <PanelCard padding="md" className="flex flex-col gap-4">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-control border border-border-ink bg-surface-2 text-ink-primary">
              <ScanEye className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-base font-semibold tracking-tight text-ink-primary">
                Forensics Lab
              </h2>
              <p className="text-xs text-ink-secondary">
                Reveal invisible screen overlays &amp; frequency watermarks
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

        <ActionButton
          variant="primary"
          size="md"
          className="w-full"
          isLoading={running}
          icon={<ScanEye className="h-4 w-4" aria-hidden="true" />}
          onClick={() => void executeFilter(params)}
        >
          {hasApplied ? 'Re-Run Filter' : 'Run Forensic Filter'}
        </ActionButton>

        {lastNote && (
          <p className="tabular-mono text-[11px] text-ink-secondary text-center">
            Active: {lastNote}
          </p>
        )}

        <div className="flex items-center gap-2 pt-1">
          <ActionButton
            variant="secondary"
            size="sm"
            className="flex-1"
            disabled={!hasApplied}
            icon={<RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />}
            onClick={handleReset}
          >
            Reset to Original
          </ActionButton>
          <ActionButton
            variant="secondary"
            size="sm"
            className="flex-1"
            disabled={!snapshotBlob}
            icon={<Download className="h-3.5 w-3.5" aria-hidden="true" />}
            onClick={handleExportSnapshot}
          >
            Export PNG
          </ActionButton>
        </div>
      </PanelCard>
    </div>
  );
}
