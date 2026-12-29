import { ChevronDown, ChevronRight, SlidersHorizontal } from 'lucide-react';
import { useState } from 'react';
import { PanelCard } from '../../components/common/PanelCard';
import { TactileInput, TactileSelect } from '../../components/common/TactileInput';
import { TactileSlider } from '../../components/common/TactileSlider';
import { TactileCheckbox, TactileToggle } from '../../components/common/TactileToggle';
import { SANITIZE_PRESETS } from '../../core/sanitizer/presets';
import type { ExportFormat, PresetId, SanitizeOptions } from '../../types/image';
import { formatMimeShort } from '../../utils/format';

interface PresetSelectorProps {
  selectedPresetId: PresetId | 'custom';
  options: SanitizeOptions;
  scrubFilename: boolean;
  onSelectPreset: (id: PresetId) => void;
  onChangeOptions: (next: SanitizeOptions) => void;
  onToggleScrubFilename: (next: boolean) => void;
}

const FORMAT_OPTIONS = [
  { value: 'image/jpeg', label: 'JPEG (.jpg)' },
  { value: 'image/png', label: 'PNG (.png — lossless)' },
  { value: 'image/webp', label: 'WebP (.webp — compact)' },
] as const;

export function PresetSelector({
  selectedPresetId,
  options,
  scrubFilename,
  onSelectPreset,
  onChangeOptions,
  onToggleScrubFilename,
}: PresetSelectorProps) {
  const [customOpen, setCustomOpen] = useState(false);

  const updateResize = (patch: Partial<NonNullable<SanitizeOptions['resize']>>) => {
    onChangeOptions({
      ...options,
      resize: {
        maintainAspectRatio: true,
        ...options.resize,
        ...patch,
      },
    });
  };

  return (
    <div className="flex flex-col gap-3">
      {/* 5 Platform Presets */}
      <div className="grid grid-cols-1 gap-2">
        {SANITIZE_PRESETS.map((preset) => {
          const active = selectedPresetId === preset.id;
          const dimText = preset.options.resize?.maxWidth
            ? `${preset.options.resize.maxWidth}px max`
            : 'Original size';
          const qText =
            preset.options.format === 'image/png'
              ? 'Lossless'
              : `Q${Math.round((preset.options.quality ?? 0.92) * 100)}`;

          return (
            <button
              key={preset.id}
              type="button"
              onClick={() => onSelectPreset(preset.id)}
              aria-pressed={active}
              className={`flex flex-col items-start gap-1 rounded-table border px-4 py-3 text-left cursor-pointer ${
                active
                  ? 'border-border-ink bg-accent text-accent-ink tactile-press-sm'
                  : 'border-border-ink bg-surface-1 text-ink-primary hover:bg-surface-2'
              }`}
            >
              <div className="flex w-full items-center justify-between gap-2">
                <span className="text-sm font-semibold">{preset.name}</span>
                <span
                  className={`tabular-mono rounded-control border px-2 py-0.5 text-[10px] font-semibold ${
                    active
                      ? 'border-border-ink bg-surface-1 text-ink-primary'
                      : 'border-border-subtle bg-surface-2 text-ink-secondary'
                  }`}
                >
                  {formatMimeShort(preset.options.format)} · {qText} · {dimText}
                </span>
              </div>
              <p
                className={`text-xs ${
                  active ? 'text-accent-ink/85' : 'text-ink-secondary'
                }`}
              >
                {preset.description}
              </p>
            </button>
          );
        })}
      </div>

      {/* Expandable Custom Settings */}
      <PanelCard padding="none">
        <button
          type="button"
          onClick={() => setCustomOpen((v) => !v)}
          aria-expanded={customOpen}
          className="flex w-full items-center justify-between gap-2 px-4 py-3 text-left cursor-pointer hover:bg-surface-2/60 rounded-panel"
        >
          <span className="inline-flex items-center gap-2 text-xs font-semibold text-ink-primary">
            <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
            Custom Export Controls
          </span>
          {customOpen ? (
            <ChevronDown className="h-4 w-4 text-ink-primary" aria-hidden="true" />
          ) : (
            <ChevronRight className="h-4 w-4 text-ink-primary" aria-hidden="true" />
          )}
        </button>

        {customOpen && (
          <div className="flex flex-col gap-3.5 border-t border-border-ink p-4">
            <TactileSelect
              id="sanitizer-format"
              label="Output Format"
              value={options.format}
              options={FORMAT_OPTIONS}
              onChange={(e) =>
                onChangeOptions({
                  ...options,
                  format: e.target.value as ExportFormat,
                  quality: e.target.value === 'image/png' ? undefined : options.quality ?? 0.9,
                })
              }
            />

            {options.format !== 'image/png' && (
              <TactileSlider
                id="sanitizer-quality"
                label="Quality"
                min={10}
                max={100}
                step={1}
                value={Math.round((options.quality ?? 0.9) * 100)}
                valueLabel={`${Math.round((options.quality ?? 0.9) * 100)}%`}
                onChange={(pct) =>
                  onChangeOptions({ ...options, quality: pct / 100 })
                }
              />
            )}

            <div className="grid grid-cols-2 gap-2.5">
              <TactileInput
                id="sanitizer-max-w"
                label="Max Width (px)"
                type="number"
                min={1}
                max={16000}
                mono
                placeholder="Original"
                value={options.resize?.maxWidth ?? ''}
                onChange={(e) =>
                  updateResize({
                    maxWidth: e.target.value ? Number(e.target.value) : undefined,
                  })
                }
              />
              <TactileInput
                id="sanitizer-max-h"
                label="Max Height (px)"
                type="number"
                min={1}
                max={16000}
                mono
                placeholder="Original"
                value={options.resize?.maxHeight ?? ''}
                onChange={(e) =>
                  updateResize({
                    maxHeight: e.target.value ? Number(e.target.value) : undefined,
                  })
                }
              />
            </div>

            <TactileToggle
              checked={options.resize?.maintainAspectRatio !== false}
              onChange={(checked) => updateResize({ maintainAspectRatio: checked })}
              label="Lock aspect ratio"
              description="Prevents stretching while capping dimensions."
            />

            {options.format === 'image/jpeg' && (
              <div className="flex items-center justify-between gap-3 pt-1">
                <label
                  htmlFor="sanitizer-bg"
                  className="text-xs font-medium text-ink-secondary"
                >
                  Matte background (alpha → JPEG)
                </label>
                <div className="inline-flex items-center gap-2 rounded-control border border-border-ink bg-surface-1 px-2.5 py-1 shadow-tactile-sm">
                  <input
                    id="sanitizer-bg"
                    type="color"
                    value={options.backgroundColor ?? '#ffffff'}
                    onChange={(e) =>
                      onChangeOptions({ ...options, backgroundColor: e.target.value })
                    }
                    className="h-5 w-6 cursor-pointer border-0 bg-transparent p-0"
                  />
                  <span className="tabular-mono text-xs font-semibold text-ink-primary">
                    {options.backgroundColor ?? '#ffffff'}
                  </span>
                </div>
              </div>
            )}
          </div>
        )}
      </PanelCard>

      {/* Filename Scrubber */}
      <PanelCard padding="sm">
        <TactileCheckbox
          checked={scrubFilename}
          onChange={onToggleScrubFilename}
          label="Scrub filename on download"
        />
        <p className="mt-1 pl-7 text-[11px] text-ink-secondary">
          Saves as <span className="tabular-mono">clean-image-&lt;id&gt;</span> to avoid
          leaking camera timestamps like <span className="tabular-mono">IMG_YYYYMMDD</span>.
        </p>
      </PanelCard>
    </div>
  );
}
