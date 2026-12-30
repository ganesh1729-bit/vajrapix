import { useEvidence } from '../../components/layout/caseState';
import { useEffect, useRef, useState, type PointerEvent } from 'react';
import type { ProvenanceGraphNode, ProvenanceGraphReport, OfflineMapPin } from '../../types/v3';
import { WORLD_MAP_PATHS, WORLD_MAP_VIEWBOX, projectLatLngToMap } from '../../store/inspection';

function Confidence({ value }: { value: 'verified' | 'inferred' }) {
  return <span className={'rounded-control border px-1.5 py-0.5 text-xs ' +
    (value === 'verified' ? 'text-accent' : 'border-dashed text-warning')}>
    {value === 'verified' ? 'Verified' : 'Inferred'}
  </span>;
}

function OfflineMap({ pin }: { pin: OfflineMapPin | null }) {
  if (!pin) return <p className="rounded-panel bg-surface-2 p-3">No EXIF GPS coordinates found in this file.</p>;
  const { x, y } = projectLatLngToMap(pin.lat, pin.lng);
  return <section className="terminal space-y-2">
    <h3 className="font-bold text-signal">EXIF GPS · {pin.regionHint}</h3>
    <svg viewBox={WORLD_MAP_VIEWBOX} className="w-full overflow-visible" role="img" aria-label="Offline world map">
      {WORLD_MAP_PATHS.map(({ d, region }, i) => <path key={i} d={d} className="fill-value/30 stroke-value/60" strokeWidth=".5"><title>{region}</title></path>)}
      <circle cx={x} cy={y} r="9" className="fill-signal/40 motion-safe:animate-pulse" />
      <circle cx={x} cy={y} r="3.5" className="fill-signal stroke-matrix"><title>{pin.label}</title></circle>
    </svg>
    <p className="font-mono text-value">{pin.label}</p>
    <p>Map rendered 100% offline. {pin.accuracyNote}</p>
  </section>;
}

const home = { x: 0, y: 0, scale: 1 };
const captions: Record<string, string> = {
  format: 'Format', dimensions: 'Dimensions', metadata: 'Metadata', encoding: 'Encoding',
  platform: 'Platform', location: 'GPS', ai: 'Local AI',
};

function tint(node: ProvenanceGraphNode) {
  if (node.severity === 'high') return '#ff8585';
  if (node.severity === 'warn') return '#fbbf24';
  if (node.kind === 'ai') return '#c4a4ff';
  return ['encoding', 'optics'].includes(node.kind) ? '#67e8f9' : '#46e2ad';
}

function zoom(view: typeof home, factor: number, x = 0, y = 0) {
  const scale = Math.min(4, Math.max(.55, view.scale * factor));
  return { scale, x: x + (view.x - x) * scale / view.scale, y: y + (view.y - y) * scale / view.scale };
}

export function EvidenceGraph({ report }: { report: ProvenanceGraphReport }) {
  const [selected, select] = useState('image');
  const [hover, highlight] = useState('');
  const [view, setView] = useState(home);
  const svg = useRef<SVGSVGElement>(null);
  const drag = useRef<{ pointer: number; id: string; start: DOMPoint; view: typeof home } | null>(null);
  const [pull, setPull] = useState({ id: '', x: 0, y: 0 });
  const frame = useRef(0);
  useEffect(() => () => cancelAnimationFrame(frame.current), []);
  const { c2pa } = useEvidence();
  const { journey } = report;
  const nodes = [...report.nodes], edges = [...report.edges];
  const invalid = c2pa?.status === 'tampered_or_invalid';
  if (c2pa && (invalid || c2pa.status === 'verified_cryptographic')) {
    const label = invalid ? 'C2PA invalid' : 'C2PA verified';
    nodes.push({ id:'signature', label, sublabel:c2pa.note, kind:'metadata', confidence:'verified', severity:invalid?'high':'info',
      x:0, y:Math.min(...nodes.map(n=>n.y))-104,
      details:[c2pa.note,c2pa.trust,c2pa.active?.issuer || '',...c2pa.validationStatus] });
    edges.push({id:'credential',source:'image',target:'signature',style:'solid',label});
  }
  const active = nodes.find(n => n.id === (hover || selected)) ?? nodes[0];
  const width = Math.max(...nodes.map(n => Math.abs(n.x))) + 89;
  const height = Math.max(...nodes.map(n => Math.abs(n.y))) + 64;

  useEffect(() => {
    const canvas = svg.current!;
    function wheel(event: WheelEvent) {
      if (!event.ctrlKey) return;
      event.preventDefault();
      const matrix = canvas.getScreenCTM();
      if (!matrix || drag.current) return;
      const p = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
      setView(v => zoom(v, Math.exp(-event.deltaY * .002), p.x, p.y));
    }
    canvas.addEventListener('wheel', wheel, { passive: false });
    return () => canvas.removeEventListener('wheel', wheel);
  }, []);

  function point(e: PointerEvent<SVGSVGElement>) {
    return new DOMPoint(e.clientX, e.clientY).matrixTransform(e.currentTarget.getScreenCTM()!.inverse());
  }
  function start(e: PointerEvent<SVGSVGElement>) {
    if (e.button !== 0 || drag.current) return;
    const target = (e.target as Element).closest('[data-node]') ?? e.currentTarget;
    target.setPointerCapture(e.pointerId);
    const id = target.getAttribute('data-node') ?? '';
    cancelAnimationFrame(frame.current);
    setPull({ id: '', x: 0, y: 0 });
    drag.current = { pointer: e.pointerId, id, start: point(e), view };
    highlight('');
    if (id) select(id);
  }
  function move(e: PointerEvent<SVGSVGElement>) {
    const d = drag.current;
    if (!d || d.pointer !== e.pointerId) return;
    const p = point(e), x = p.x - d.start.x, y = p.y - d.start.y;
    if (d.id) setPull({ id: d.id, x: x / d.view.scale, y: y / d.view.scale });
    else setView({ ...d.view, x: d.view.x + x, y: d.view.y + y });
  }
  function release(e: PointerEvent<SVGSVGElement>) {
    if (drag.current?.pointer !== e.pointerId) return;
    drag.current = null;
    if (!pull.id || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setPull({ id: '', x: 0, y: 0 });
      return;
    }
    const startTime = performance.now();
    function rebound(now: number) {
      const t = Math.max(0, now - startTime) / 55;
      const remaining = (1 + t) * Math.exp(-t);
      if (t < 10) {
        setPull({ id: pull.id, x: pull.x * remaining, y: pull.y * remaining });
        frame.current = requestAnimationFrame(rebound);
      } else setPull({ id: '', x: 0, y: 0 });
    }
    frame.current = requestAnimationFrame(rebound);
  }

  const lit = new Set([active?.id]);
  const degree = new Map<string, Set<string>>();
  for (const { source, target } of edges) {
    for (const [a, b] of [[source, target], [target, source]] as const) {
      if (a === active?.id) lit.add(b);
      if (!degree.has(a)) degree.set(a, new Set());
      degree.get(a)!.add(b);
    }
  }
  // Immediate pointer tracking with elastic displacement of connected nodes.
  const positions = new Map(nodes.map(n => {
    const weight = n.id === pull.id ? 1 : degree.get(n.id)?.has(pull.id) ? .22 : .05;
    return [n.id, { x: n.x + pull.x * weight, y: n.y + pull.y * weight }];
  }));
  return <div className="space-y-4 text-sm [overflow-wrap:anywhere]">
    <section className="space-y-3 rounded-panel border border-border-subtle bg-surface-1 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-bold">Evidence graph</h2>
        <div className="flex gap-1 font-mono text-xs [&>button]:rounded-control [&>button]:bg-surface-2 [&>button]:p-2">
          <button type="button" aria-label="Zoom out" onClick={() => setView(v => zoom(v, .8))}>−</button>
          <button type="button" aria-label="Zoom in" onClick={() => setView(v => zoom(v, 1.25))}>+</button>
          <button type="button" onClick={() => setView(home)}>Reset view</button>
        </div>
      </div>
      <svg ref={svg} viewBox={`${-width} ${-height} ${2 * width} ${2 * height}`}
        className="evidence-sky w-full cursor-grab touch-none rounded-panel select-none active:cursor-grabbing"
        onPointerDown={start} onPointerMove={move} onLostPointerCapture={release}
        onPointerUp={release} onPointerCancel={release} aria-label="Select evidence to inspect">
        <g className="motion-safe:transition-transform motion-safe:duration-150"
          style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})` }}>
          {edges.map(e => {
            const a = positions.get(e.source), b = positions.get(e.target);
            if (!a || !b) return null;
            const dashed = e.style === 'dashed';
            const bright = active?.id === e.source || active?.id === e.target;
            const bend = edges.some(other => other !== e && other.target === e.target)
              ? (dashed ? 22 : -22) / (Math.hypot(b.x-a.x, b.y-a.y) || 1) : 0;
            const cx = (a.x+b.x)/2 - bend*(b.y-a.y), cy = (a.y+b.y)/2 + bend*(b.x-a.x);
            return <path key={e.id} d={`M${a.x} ${a.y} Q${cx} ${cy} ${b.x} ${b.y}`}
              fill="none" vectorEffect="non-scaling-stroke" stroke={invalid && e.target==='signature'?'#ff8585':dashed ? '#ccbaff' : '#86ceb8'}
              strokeWidth={bright ? 1.35 : 1} opacity={bright ? .62 : .14}
              strokeDasharray={dashed ? '4 5' : undefined}><title>{e.label}</title></path>;
          })}
          {nodes.map(n => {
            const { x, y } = positions.get(n.id)!;
            const r = 8 + 5 * Math.sqrt(degree.get(n.id)?.size ?? 0);
            const focused = active === n;
            return <g key={n.id} data-node={n.id} role="button" tabIndex={0} aria-pressed={selected === n.id}
              aria-label={n.label} className="cursor-grab" transform={`translate(${x} ${y})`}
              opacity={lit.has(n.id) ? 1 : .42} color={tint(n)}
              onPointerEnter={e => { if (!drag.current && e.pointerType !== 'touch') highlight(n.id); }}
              onPointerLeave={() => highlight('')} onFocus={() => highlight(n.id)} onBlur={() => highlight('')}
              onClick={() => select(n.id)} onKeyDown={e => {
                if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); select(n.id); highlight(''); }
              }}>
              <circle r="32" fill="transparent" />
              <circle r={r + 7} fill="currentColor" fillOpacity=".1" stroke={focused ? 'currentColor' : 'none'} />
              <circle r={r} fill="currentColor" style={{ filter: 'drop-shadow(0 0 7px currentColor)' }} />
              <text textAnchor="middle" y={r + 29} fontSize="23" fontWeight="600"
                fill={focused ? '#fff' : '#c3d2ce'} stroke="var(--sky)" strokeWidth="6" paintOrder="stroke">
                {n.id==='signature'?n.label:captions[n.kind] ?? n.label}
              </text>
            </g>;
          })}
        </g>
      </svg>
      <p className="text-xs text-ink-secondary">Solid · Verified in file · Dashed · Inferred</p>
      {active && <div key={active.id} aria-live="polite" className="max-h-44 space-y-1 overflow-auto rounded-control bg-surface-2 p-3 font-mono text-xs">
        <strong>{active.label}</strong> {active.id!=='signature' && <Confidence value={active.confidence} />}
        {active.details.map((line,i) => <p key={i}>{line}</p>)}
      </div>}
      {report.summaryNotes.map(note => <p key={note} className="text-xs text-ink-secondary">{note}</p>)}
    </section>
    <OfflineMap pin={report.mapPin} />
    <section className="rounded-panel border border-border-subtle bg-surface-1 p-4">
      <h2 className="mb-4 font-bold">Reconstructed file journey</h2>
      <ol className="ml-3 border-l border-border-ink">
        {journey.map(h => <li key={h.step} className="relative space-y-1 pb-5 pl-6 last:pb-0">
          <span className="absolute -left-3 grid size-6 place-items-center rounded-full bg-accent font-mono text-xs text-accent-ink">{h.step}</span>
          <div className="flex flex-wrap items-center gap-2"><strong>{h.title}</strong><Confidence value={h.confidence} /></div>
          <p>{h.actor} · {h.medium}</p>
          {h.timestamp && <time className="font-mono text-xs">{h.timestamp}</time>}
          {h.evidence.map((line,i) => <p key={i} className="text-xs text-ink-secondary">{line}</p>)}
        </li>)}
      </ol>
    </section>
  </div>;
}
