import { TactileSlider } from '../../components/common/TactileSlider';
import type { ForensicParams } from '../../types/forensics';

interface ContrastProps {
  params: Extract<ForensicParams, { mode: 'levels' | 'clahe' | 'ela' }>;
  onChange: (next: ForensicParams) => void;
}

export function ContrastControls({ params, onChange }: ContrastProps) {
  return (
    <>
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

      {params.mode === 'ela' && (
        <>
          <p className="text-sm text-ink-secondary">
            Error Level Analysis amplifies differences after JPEG recompression.
            Bright regions can also reflect ordinary edges or texture. They do not prove editing.
            Transparent areas are flattened on white.
          </p>
          <TactileSlider id="ela-quality" label="JPEG quality" min={10} max={100} step={1}
            value={Math.round(params.quality * 100)} valueLabel={`${Math.round(params.quality * 100)}%`}
            onChange={value => onChange({ ...params, quality: value / 100 })} />
          <TactileSlider id="ela-gain" label="Error gain" min={1} max={64} step={1}
            value={params.gain} valueLabel={`${params.gain}×`}
            onChange={gain => onChange({ ...params, gain })} />
        </>
      )}
    </>
  );
}
