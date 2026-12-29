import { Download, Eye } from 'lucide-react';
import { useState } from 'react';
import { ActionButton } from '../../components/common/ActionButton';
import { TactileInput, TactileSelect } from '../../components/common/TactileInput';
import { TactileSlider } from '../../components/common/TactileSlider';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import type { ExportFormat } from '../../types/image';
import type { VisibleWatermarkOpts, VisibleWatermarkPosition } from '../../types/watermark';
import {
  downloadBlob,
  extensionForMime,
  rawPixelsToPngBlob,
  stripFileExtension,
} from '../../utils/format';
import { imageEngine } from '../../workers/workerClient';

const POSITION_OPTIONS: ReadonlyArray<{ id: VisibleWatermarkPosition; label: string }> = [
  { id: 'tiled', label: 'Tiled' },
  { id: 'center', label: 'Center' },
  { id: 'top-left', label: 'Top-Left' },
  { id: 'top-right', label: 'Top-Right' },
  { id: 'bottom-left', label: 'Bottom-Left' },
  { id: 'bottom-right', label: 'Bottom-Right' },
];

const EXPORT_OPTIONS = [
  { value: 'image/png', label: 'PNG (Lossless)' },
  { value: 'image/jpeg', label: 'JPEG (Q92)' },
  { value: 'image/webp', label: 'WebP (Q90)' },
] as const;

export function VisibleTab() {
  const name = useWorkspaceStore((s) => s.name);
  const ensureRawPixels = useWorkspaceStore((s) => s.ensureRawPixels);
  const setProcessedOutput = useWorkspaceStore((s) => s.setProcessedOutput);
  const setLoading = useWorkspaceStore((s) => s.setLoading);
  const setError = useWorkspaceStore((s) => s.setError);
  const showToast = useWorkspaceStore((s) => s.showToast);

  const [opts, setOpts] = useState<VisibleWatermarkOpts>({
    text: 'CONFIDENTIAL · DO NOT SHARE',
    opacity: 0.25,
    fontSize: 32,
    color: '#111113',
    angleDeg: -25,
    position: 'tiled',
  });
  const [exportFormat, setExportFormat] = useState<ExportFormat>('image/png');
  const [running, setRunning] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [lastPixels, setLastPixels] = useState<{
    data: Uint8ClampedArray;
    width: number;
    height: number;
  } | null>(null);

  const handleApplyPreview = async () => {
    setRunning(true);
    setError(null);
    setLoading(true, 'Rendering visible watermark…');
    const start = performance.now();

    try {
      const pixels = await ensureRawPixels();
      if (!pixels) return;
      const marked = await imageEngine.applyVisibleWatermark(pixels, opts);
      const durationMs = Number((performance.now() - start).toFixed(1));
      const blob = await rawPixelsToPngBlob(marked);

      setLastPixels(marked);
      setProcessedOutput(blob, {
        label: 'Visible Watermark',
        width: marked.width,
        height: marked.height,
        durationMs,
        mimeType: 'image/png',
        sizeBytes: blob.size,
      });
      showToast('Watermark preview updated', 'success');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to apply visible watermark.'
      );
    } finally {
      setRunning(false);
      setLoading(false);
    }
  };

  const handleDownload = async () => {
    setDownloading(true);
    setError(null);
    try {
      let target = lastPixels;
      if (!target) {
        const pixels = await ensureRawPixels();
        if (!pixels) return;
        target = await imageEngine.applyVisibleWatermark(pixels, opts);
        setLastPixels(target);
      }

      const quality = exportFormat === 'image/jpeg' ? 0.92 : exportFormat === 'image/webp' ? 0.9 : undefined;
      const buf = await imageEngine.encodePixelsToImage(target, exportFormat, quality);
      const blob = new Blob([buf], { type: exportFormat });
      const ext = extensionForMime(exportFormat);
      const base = stripFileExtension(name) || 'image';
      downloadBlob(blob, `${base}_watermarked.${ext}`);
      showToast(`Downloaded ${base}_watermarked.${ext}`, 'success');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to export watermarked image.'
      );
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <TactileInput
        id="wm-text"
        label="Watermark Text"
        value={opts.text}
        onChange={(e) => setOpts({ ...opts, text: e.target.value })}
        placeholder="e.g., DRAFT · Internal Use Only"
      />

      <div className="space-y-1.5">
        <span className="text-xs font-semibold text-ink-secondary">Layout / Position</span>
        <div className="grid grid-cols-3 gap-1.5">
          {POSITION_OPTIONS.map((pos) => {
            const active = opts.position === pos.id;
            return (
              <button
                key={pos.id}
                type="button"
                onClick={() => setOpts({ ...opts, position: pos.id })}
                className={`rounded-control border py-1.5 text-xs font-semibold cursor-pointer ${
                  active
                    ? 'bg-accent text-accent-ink border-border-ink tactile-press-sm'
                    : 'bg-surface-2 text-ink-primary border-border-subtle hover:bg-surface-1'
                }`}
              >
                {pos.label}
              </button>
            );
          })}
        </div>
      </div>

      <TactileSlider
        id="wm-opacity"
        label="Opacity"
        min={5}
        max={100}
        step={1}
        value={Math.round(opts.opacity * 100)}
        valueLabel={`${Math.round(opts.opacity * 100)}%`}
        onChange={(v) => setOpts({ ...opts, opacity: v / 100 })}
      />

      <TactileSlider
        id="wm-size"
        label="Font Size"
        min={12}
        max={160}
        step={2}
        value={opts.fontSize}
        valueLabel={`${opts.fontSize}px`}
        onChange={(fontSize) => setOpts({ ...opts, fontSize })}
      />

      <TactileSlider
        id="wm-angle"
        label="Rotation Angle"
        min={-90}
        max={90}
        step={5}
        value={opts.angleDeg}
        valueLabel={`${opts.angleDeg}°`}
        onChange={(angleDeg) => setOpts({ ...opts, angleDeg })}
      />

      <div className="flex items-center justify-between gap-3">
        <label htmlFor="wm-color" className="text-xs font-semibold text-ink-secondary">
          Text Color
        </label>
        <div className="inline-flex items-center gap-2 rounded-control border border-border-ink bg-surface-1 px-2.5 py-1 shadow-tactile-sm">
          <input
            id="wm-color"
            type="color"
            value={opts.color}
            onChange={(e) => setOpts({ ...opts, color: e.target.value })}
            className="h-5 w-6 cursor-pointer border-0 bg-transparent p-0"
          />
          <span className="tabular-mono text-xs font-semibold text-ink-primary">
            {opts.color}
          </span>
        </div>
      </div>

      <TactileSelect
        id="wm-export"
        label="Download Format"
        value={exportFormat}
        options={EXPORT_OPTIONS}
        onChange={(e) => setExportFormat(e.target.value as ExportFormat)}
      />

      <div className="flex flex-col gap-2 pt-1">
        <ActionButton
          variant="primary"
          size="lg"
          className="w-full"
          isLoading={running}
          disabled={!opts.text.trim()}
          icon={<Eye className="h-4 w-4" aria-hidden="true" />}
          onClick={() => void handleApplyPreview()}
        >
          Apply Preview
        </ActionButton>

        <ActionButton
          variant="secondary"
          size="md"
          className="w-full"
          isLoading={downloading}
          disabled={!opts.text.trim()}
          icon={<Download className="h-4 w-4" aria-hidden="true" />}
          onClick={() => void handleDownload()}
        >
          Download Watermarked Image
        </ActionButton>
      </div>
    </div>
  );
}
