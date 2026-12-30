import { useEffect, useState } from 'react';
import { useAiStore } from '../../store/useAiStore';
import { DrawingSurface, type Point } from '../../components/common/DrawingSurface';
import { PanelCard } from '../../components/common/PanelCard';
import { TactileInput, TactileSelect } from '../../components/common/TactileInput';
import { useWorkspaceStore, workspaceGuard } from '../../store/useWorkspaceStore';
import type { DistanceEstimateResult, DistanceReferencePreset } from '../../types/v2';
import { imageEngine } from '../../workers/workerClient';

const objects = [
  { value: 'adult-person', label: 'Adult Person' }, { value: 'doorway', label: 'Doorway' },
  { value: 'sedan-height', label: 'Sedan' }, { value: 'license-plate', label: 'License Plate' },
  { value: 'a4-page', label: 'A4 Page' }, { value: 'custom', label: 'Custom meters' },
];

export function DistancePanel() {
  const { dimensions, inspectResult } = useWorkspaceStore();
  const depth = useAiStore(s => s.aiDepthResult);
  const [cue, setCue] = useState<number>();
  const [lens, change] = useState(String(inspectResult?.optical.focalLength35mm ?? ''));
  const [preset, select] = useState<DistanceReferencePreset>('adult-person');
  const [custom, edit] = useState('');
  const [span, measure] = useState('');
  const [points, mark] = useState<Point[]>([]);
  const [presets, load] = useState<Awaited<ReturnType<typeof imageEngine.distancePresets>>>();
  const [result, show] = useState<DistanceEstimateResult>();
  const [error, fail] = useState('');
  const meters = preset === 'custom' ? custom : presets?.[preset];
  useEffect(() => {
    const current = workspaceGuard();
    void imageEngine.distancePresets().then(data => { if (current()) load(data); },
      () => { if (current()) fail('Could not load presets. Try custom meters.'); });
  }, []);
  useEffect(() => {
    const current = workspaceGuard();
    show(undefined);
    fail('');
    if (!dimensions || !meters || !lens || !span) return;
    let active = true;
    void imageEngine.estimateSubjectDistance({
      focalLength35mm: Number(lens), imageHeightPx: dimensions.height, subjectHeightPx: Number(span),
      realHeightMeters: Number(meters), orientation: dimensions.height > dimensions.width ? 'portrait' : 'landscape',
    }).then(value => { if (active && current()) show(value); },
      err => { if (active && current()) fail(err instanceof Error ? err.message : 'Check your measurements.'); });
    return () => { active = false; };
  }, [dimensions, lens, span, meters]);

  return <PanelCard className="space-y-3 text-sm">
    <h2 className="font-bold">Distance Estimator</h2>
    <TactileInput label="35 mm equivalent focal length (mm)" placeholder="Enter focal length" type="number"
      min={0} step="any" value={lens} onChange={e => change(e.target.value)} />
    <TactileSelect label="Reference object" options={objects} value={preset}
      onChange={e => select(e.target.value as DistanceReferencePreset)} />
    <div className="grid grid-cols-2 gap-2">
      <TactileInput label="Real height (m)" type="number" min={0} step="any" readOnly={preset !== 'custom'}
        value={meters ?? ''} onChange={e => edit(e.target.value)} />
      <TactileInput label="Pixel height" type="number" min={1} max={dimensions?.height}
        value={span} onChange={e => { mark([]); measure(e.target.value); }} />
    </div>
    <p>On the main preview, drag from the top of the object to its base, or enter its pixel height.</p>
    {depth && <p className="terminal" role="status">Tap to sample relative depth · Higher means nearer.
      {cue !== undefined && <span className="text-signal"> {cue.toFixed(3)} / 1</span>}</p>}
    <DrawingSurface label="Measure vertical span" commit={path => {
      if (depth && dimensions) {
        const a = path[0]!, b = path[path.length-1]!;
        const x = Math.min(depth.width-1, Math.floor(b.x * depth.width / dimensions.width));
        const y = Math.min(depth.height-1, Math.floor(b.y * depth.height / dimensions.height));
        setCue(depth.normalizedDepth[y * depth.width + x]);
        if (Math.hypot(b.x-a.x,b.y-a.y) < 3) return;
      }
      mark(path);
      measure(String(Math.round(Math.abs(path[0]!.y - path[path.length - 1]!.y))));
    }} render={path => {
      const line = path.length ? path : points;
      const a = line[0], b = line[line.length - 1];
      return a && b && <line x1={a.x} x2={a.x} y1={a.y} y2={b.y}
        className="stroke-signal" strokeWidth={4} vectorEffect="non-scaling-stroke" />;
    }} />
    {error && <p role="alert" className="text-danger">{error}</p>}
    {result && <div className="terminal space-y-2" role="status">
      <div className="text-signal">{result.distanceMeters.toFixed(2)} m · {result.distanceFeet.toFixed(2)} ft</div>
      <div>Vertical FoV {result.fieldOfViewDeg.toFixed(1)}° · <span className="rounded-control border px-1">
        {result.confidence} confidence</span></div>
      {result.assumptions.map(text => <p key={text}>{text}</p>)}
    </div>}
  </PanelCard>;
}
