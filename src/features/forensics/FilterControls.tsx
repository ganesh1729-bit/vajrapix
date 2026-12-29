import { Info } from 'lucide-react';
import { TactileSlider } from '../../components/common/TactileSlider';
import { TactileToggle } from '../../components/common/TactileToggle';
import type { ColorChannel, ForensicMode, ForensicParams } from '../../types/forensics';

const MODE_TABS: ReadonlyArray<{ id: ForensicMode; label: string }> = [
  { id: 'bitplane', label: 'Bit-Plane' },
  { id: 'levels', label: 'Levels' },
  { id: 'clahe', label: 'CLAHE' },
  { id: 'channel', label: 'Channels' },
  { id: 'fft', label: '2D FFT' },
];

const BIT_PLANES = [0, 1, 2, 3, 4, 5, 6, 7] as const;

const BITPLANE_CHANNELS: ReadonlyArray<{ id: 'r' | 'g' | 'b' | 'rgb'; label: string }> = [
  { id: 'rgb', label: 'RGB' },
  { id: 'r', label: 'R' },
  { id: 'g', label: 'G' },
  { id: 'b', label: 'B' },
];

const COLOR_CHANNELS: ReadonlyArray<{ id: ColorChannel; label: string }> = [
  { id: 'r', label: 'Red' },
  { id: 'g', label: 'Green' },
  { id: 'b', label: 'Blue' },
  { id: 'luminance', label: 'Luminance' },
  { id: 'chroma-diff', label: 'Chroma Diff' },
];

const FFT_CHANNELS: ReadonlyArray<{ id: 'r' | 'g' | 'b' | 'luminance'; label: string }> = [
  { id: 'luminance', label: 'Luma' },
  { id: 'r', label: 'Red' },
  { id: 'g', label: 'Green' },
  { id: 'b', label: 'Blue' },
];

export function defaultParamsForMode(mode: ForensicMode): ForensicParams {
  switch (mode) {
    case 'bitplane':
      return { mode: 'bitplane', bit: 0, channel: 'rgb' };
    case 'levels':
      return { mode: 'levels', blackPoint: 250, whitePoint: 255, gamma: 1.0 };
    case 'clahe':
      return { mode: 'clahe', clipLimit: 25, tileGridSize: 8 };
    case 'channel':
      return { mode: 'channel', channel: 'chroma-diff', invert: false };
    case 'fft':
      return { mode: 'fft', channel: 'luminance', boost: 1.4, maxSize: 512 };
  }
}

interface FilterControlsProps {
  params: ForensicParams;
  onChange: (next: ForensicParams) => void;
}

export function FilterControls({ params, onChange }: FilterControlsProps) {
  return (
    <div className="flex flex-col gap-4">
      {/* Mode Segmented Pills */}
      <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Forensic filter modes">
        {MODE_TABS.map(({ id, label }) => {
          const active = params.mode === id;
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => onChange(defaultParamsForMode(id))}
              className={`rounded-control border px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                active
                  ? 'bg-accent text-accent-ink border-border-ink tactile-press-sm'
                  : 'bg-surface-2 text-ink-secondary border-border-subtle hover:text-ink-primary'
              }`}
            >
              {label}
            </button>
          );
        })}
      </div>

      {/* Mode-Specific Controls */}
      <div className="rounded-table border border-border-ink bg-surface-1 p-4 space-y-4">
        {params.mode === 'bitplane' && (
          <>
            <div className="space-y-1.5">
              <span className="text-xs font-semibold text-ink-secondary">Channel</span>
              <div className="grid grid-cols-4 gap-1.5">
                {BITPLANE_CHANNELS.map((ch) => (
                  <button
                    key={ch.id}
                    type="button"
                    onClick={() => onChange({ ...params, channel: ch.id })}
                    className={`rounded-control border py-1.5 text-xs font-semibold cursor-pointer ${
                      params.channel === ch.id
                        ? 'bg-accent text-accent-ink border-border-ink tactile-press-sm'
                        : 'bg-surface-2 text-ink-primary border-border-subtle hover:bg-surface-1'
                    }`}
                  >
                    {ch.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-ink-secondary">
                  Bit Plane (0 = LSB · 7 = MSB)
                </span>
                <span className="tabular-mono text-xs font-semibold text-ink-primary">
                  Bit {params.bit}
                </span>
              </div>
              <div className="grid grid-cols-8 gap-1">
                {BIT_PLANES.map((bit) => (
                  <button
                    key={bit}
                    type="button"
                    onClick={() => onChange({ ...params, bit })}
                    className={`rounded-checkbox border py-1.5 tabular-mono text-xs font-semibold cursor-pointer ${
                      params.bit === bit
                        ? 'bg-accent text-accent-ink border-border-ink tactile-press-sm'
                        : 'bg-surface-2 text-ink-primary border-border-subtle hover:bg-surface-1'
                    }`}
                  >
                    {bit}
                  </button>
                ))}
              </div>
            </div>
          </>
        )}

        {params.mode === 'levels' && (
          <>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() =>
                  onChange({ mode: 'levels', blackPoint: 250, whitePoint: 255, gamma: 1.0 })
                }
                className="rounded-control border border-border-ink bg-surface-2 px-2.5 py-1 text-[11px] font-semibold text-ink-primary tactile-press-sm cursor-pointer"
              >
                250–255 White Reveal
              </button>
              <button
                type="button"
                onClick={() =>
                  onChange({ mode: 'levels', blackPoint: 0, whitePoint: 15, gamma: 1.0 })
                }
                className="rounded-control border border-border-ink bg-surface-2 px-2.5 py-1 text-[11px] font-semibold text-ink-primary tactile-press-sm cursor-pointer"
              >
                0–15 Shadow Reveal
              </button>
            </div>

            <TactileSlider
              id="levels-bp"
              label="Black Point"
              min={0}
              max={254}
              value={params.blackPoint}
              onChange={(blackPoint) =>
                onChange({
                  ...params,
                  blackPoint,
                  whitePoint: Math.max(blackPoint + 1, params.whitePoint),
                })
              }
            />
            <TactileSlider
              id="levels-wp"
              label="White Point"
              min={1}
              max={255}
              value={params.whitePoint}
              onChange={(whitePoint) =>
                onChange({
                  ...params,
                  whitePoint,
                  blackPoint: Math.min(params.blackPoint, whitePoint - 1),
                })
              }
            />
            <TactileSlider
              id="levels-gamma"
              label="Gamma"
              min={0.2}
              max={4.0}
              step={0.1}
              value={params.gamma}
              valueLabel={params.gamma.toFixed(1)}
              onChange={(gamma) => onChange({ ...params, gamma })}
            />
          </>
        )}

        {params.mode === 'clahe' && (
          <>
            <TactileSlider
              id="clahe-clip"
              label="Clip Limit"
              min={2}
              max={60}
              step={1}
              value={params.clipLimit}
              onChange={(clipLimit) => onChange({ ...params, clipLimit })}
            />
            <TactileSlider
              id="clahe-grid"
              label="Tile Grid Size"
              min={2}
              max={16}
              step={1}
              value={params.tileGridSize}
              valueLabel={`${params.tileGridSize}×${params.tileGridSize}`}
              onChange={(tileGridSize) => onChange({ ...params, tileGridSize })}
            />
          </>
        )}

        {params.mode === 'channel' && (
          <>
            <div className="flex flex-wrap gap-1.5">
              {COLOR_CHANNELS.map((ch) => (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() => onChange({ ...params, channel: ch.id })}
                  className={`rounded-control border px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                    params.channel === ch.id
                      ? 'bg-accent text-accent-ink border-border-ink tactile-press-sm'
                      : 'bg-surface-2 text-ink-primary border-border-subtle hover:bg-surface-1'
                  }`}
                >
                  {ch.label}
                </button>
              ))}
            </div>

            <TactileToggle
              checked={Boolean(params.invert)}
              onChange={(invert) => onChange({ ...params, invert })}
              label="Invert output"
              description="Darkens bright faint marks on light backgrounds."
            />
          </>
        )}

        {params.mode === 'fft' && (
          <>
            <div className="grid grid-cols-4 gap-1.5">
              {FFT_CHANNELS.map((ch) => (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() => onChange({ ...params, channel: ch.id })}
                  className={`rounded-control border py-1.5 text-xs font-semibold cursor-pointer ${
                    params.channel === ch.id
                      ? 'bg-accent text-accent-ink border-border-ink tactile-press-sm'
                      : 'bg-surface-2 text-ink-primary border-border-subtle hover:bg-surface-1'
                  }`}
                >
                  {ch.label}
                </button>
              ))}
            </div>

            <TactileSlider
              id="fft-boost"
              label="Log-Magnitude Boost"
              min={0.5}
              max={3.0}
              step={0.1}
              value={params.boost}
              valueLabel={`${params.boost.toFixed(1)}×`}
              onChange={(boost) => onChange({ ...params, boost })}
            />

            <div className="flex items-start gap-2 rounded-table border border-border-subtle bg-surface-2 px-3 py-2 text-[11px] text-ink-secondary leading-relaxed">
              <Info className="h-3.5 w-3.5 shrink-0 mt-0.5 text-ink-primary" aria-hidden="true" />
              <span>
                The center represents low spatial frequencies. Symmetric bright dots,
                arcs, or concentric rings away from the center often indicate blind
                frequency-domain watermarks or periodic synthetic patterns.
              </span>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
