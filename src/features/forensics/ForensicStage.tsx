import { useLanguage } from '../../i18n';
import { TactileToggle } from '../../components/common/TactileToggle';
import { useLayoutEffect } from 'react';
import { create } from 'zustand';
import { minLoupe, maxLoupe } from '../../components/common/loupe';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import type { Box, Region } from '../../core/forensics/anomalyHotspots';
import type { Pair } from '../../core/forensics/cloneDetector';

interface Selection {
  source: string | null;
  regions: Region[];
  pairs: Pair[];
  preview?: {target?: Box};
  layer: string | null;
}

const emptyRegions: Region[] = [];
const emptyPairs: Pair[] = [];

// Only the mounted Filters or Depth panel owns the stage. Distance has its own gestures.
export const useStageSelection = create<{ selection: Selection | null }>(() => ({ selection: null }));

export function useForensicStage(source: string | null, layer: string | null,
  regions = emptyRegions, pairs = emptyPairs, preview?: Selection['preview']) {
  useLayoutEffect(() => {
    const selection = { source, layer, regions, pairs, preview };
    useStageSelection.setState({ selection });
    return () => {
      if (useStageSelection.getState().selection === selection) useStageSelection.setState({ selection: null });
    };
  }, [source, layer, regions, pairs, preview]);
}

const colors = ['#ffb300', '#22d3ee', '#f472b6', '#a3e635', '#c4b5fd'];
const pct = (value: number) => value * 100 + '%';

export function RegionsOverlay({ selection, split }: { selection: Selection; split: number }) {
  const { pairs, regions } = selection;
  const target = selection.preview?.target;
  const boxes = pairs.length ? pairs.flatMap(pair => [pair.sourceBox, pair.targetBox]) : regions;
  if (!boxes.length) return null;
  return <svg aria-hidden="true" className="pointer-events-none absolute inset-0 size-full"
    style={{ clipPath: 'inset(0 ' + (100 - split) + '% 0 0)' }}>
    {pairs.map(({ sourceBox: a, targetBox: b }, i) =>
      <line key={i} stroke={colors[i]} strokeWidth={2}
        x1={pct(a.x + a.w / 2)} y1={pct(a.y + a.h / 2)}
        x2={pct(b.x + b.w / 2)} y2={pct(b.y + b.h / 2)} />)}
    {boxes.map((box, i) => {
      const n = pairs.length ? Math.floor(i / 2) : i;
      const focused = target?.x === box.x && target.y === box.y;
      return <g key={i}>
        <rect x={pct(box.x)} y={pct(box.y)} width={pct(box.w)} height={pct(box.h)}
          fill="none" stroke={colors[n]} strokeWidth={focused ? 3 : 1.5} />
        <text x={pct(box.x)} y={pct(box.y)} dy={13} fontSize={13} fontWeight="bold"
          fill={colors[n]} stroke="black" strokeWidth={3} paintOrder="stroke">
          {n+1}{pairs.length ? (i % 2 ? 'B' : 'A') : ''}
        </text>
      </g>;
    })}
  </svg>;
}

export const defaults = { original: false, opacity: 100, overlay: true, power: 0 };
type Settings = typeof defaults;

export function ForensicToolbar({ value, change, hasLayer, hasRegions, peeking }: {
  value: Settings; change: (patch: Partial<Settings>) => void;
  hasLayer: boolean; hasRegions: boolean; peeking: boolean;
}) {
  const { t, label: translate } = useLanguage();
  const original = value.original || peeking;
  const diameter = useWorkspaceStore(s => s.loupeSize);
  const configure = useWorkspaceStore(s => s.configure);
  return <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-control border border-border-subtle bg-surface-1 p-2 text-xs text-ink-primary">
    <div className="flex rounded-control bg-surface-2 p-0.5" role="group" aria-label="Compare forensic layer">
      {['Forensic Layer', 'Original'].map((label, i) =>
        <button key={label} disabled={!hasLayer} aria-pressed={original === !!i}
          className="rounded-control px-2 py-1 font-semibold aria-pressed:bg-accent aria-pressed:text-accent-ink disabled:opacity-60"
          onClick={() => change({ original: !!i })}>{translate(label)}</button>)}
    </div>
    <label className="flex items-center gap-1">{t('Opacity')}
      <input type="range" min={0} max={100} className="w-20 accent-accent"
        disabled={!hasLayer || original} value={value.opacity}
        onChange={e => change({ opacity: +e.target.value })} />
      <span className="w-8 font-mono">{value.opacity}%</span>
    </label>
    {hasRegions && <div><TactileToggle label={t('Regions / Clones')} checked={value.overlay}
      onChange={overlay => change({ overlay })} /></div>}
    <div className="flex flex-wrap items-center gap-2">
    <label className="flex items-center gap-1">{t('Loupe')}
      <select aria-label={t('Loupe')} className="rounded-control bg-surface-2 p-1 font-mono"
        value={value.power} onChange={e => change({ power: +e.target.value })}>
        {[0, 2, 4, 8, 12].map(v => <option key={v} value={v}>{v ? v + '×' : t('Off')}</option>)}
      </select>
    </label>
    <label className="flex items-center gap-1">{t('Loupe Size')}
      <input type="range" aria-label={t('Loupe Size')} min={minLoupe} max={maxLoupe} value={diameter}
        className="w-20 accent-accent" onChange={e => configure({loupeSize: +e.target.value})} />
      <span className="w-10 font-mono">{diameter}px</span>
    </label>
    </div>
  </div>;
}
