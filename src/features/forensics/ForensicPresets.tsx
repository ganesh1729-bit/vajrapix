import { Sparkles, Zap } from 'lucide-react';
import type { ForensicParams } from '../../types/forensics';

export interface ForensicPreset {
  id: string;
  title: string;
  subtitle: string;
  params: ForensicParams;
}

export const FORENSIC_PRESETS: readonly ForensicPreset[] = [
  {
    id: 'bit0-corporate',
    title: 'Corporate App Watermark',
    subtitle: 'Bit-Plane 0 · RGB',
    params: { mode: 'bitplane', bit: 0, channel: 'rgb' },
  },
  {
    id: 'levels-white',
    title: 'Low-Opacity White BG',
    subtitle: 'Levels 250–255',
    params: { mode: 'levels', blackPoint: 250, whitePoint: 255, gamma: 1.0 },
  },
  {
    id: 'clahe-mixed',
    title: 'Mixed BG CLAHE',
    subtitle: 'Clip 35 · 8×8 grid',
    params: { mode: 'clahe', clipLimit: 35, tileGridSize: 8 },
  },
  {
    id: 'fft-blind',
    title: '2D FFT Blind Mark',
    subtitle: 'Frequency Spectrum',
    params: { mode: 'fft', channel: 'luminance', boost: 1.4, maxSize: 512 },
  },
];

interface ForensicPresetsProps {
  activePresetId: string | null;
  onSelect: (preset: ForensicPreset) => void;
}

export function ForensicPresets({ activePresetId, onSelect }: ForensicPresetsProps) {
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-ink-secondary">
        <Zap className="h-3.5 w-3.5 text-ink-primary" aria-hidden="true" />
        <span>Quick-Scan Presets</span>
      </div>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {FORENSIC_PRESETS.map((preset) => {
          const active = activePresetId === preset.id;
          return (
            <button
              key={preset.id}
              type="button"
              onClick={() => onSelect(preset)}
              aria-pressed={active}
              className={`flex flex-col items-start gap-0.5 rounded-table border px-3 py-2.5 text-left cursor-pointer ${
                active
                  ? 'border-border-ink bg-accent text-accent-ink tactile-press-sm'
                  : 'border-border-ink bg-surface-1 text-ink-primary hover:bg-surface-2'
              }`}
            >
              <span className="inline-flex items-center gap-1 text-xs font-semibold">
                <Sparkles className="h-3 w-3 shrink-0" aria-hidden="true" />
                {preset.title}
              </span>
              <span
                className={`tabular-mono text-[10px] ${
                  active ? 'text-accent-ink/85' : 'text-ink-secondary'
                }`}
              >
                {preset.subtitle}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
