import { useState } from 'react';
import type { ProvenanceGraphReport, OfflineMapPin } from '../../types/v3';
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

export function EvidenceGraph({ report }: { report: ProvenanceGraphReport }) {
  const [selected, select] = useState('image');
  const { nodes, edges, journey } = report;
  const lookup = new Map(nodes.map(n => [n.id, n]));
  const active = lookup.get(selected) ?? nodes[0];
  const top = Math.min(...nodes.map(n => n.y)) - 90;
  const height = Math.max(...nodes.map(n => n.y)) + 90 - top;
  return <div className="space-y-4 text-sm [overflow-wrap:anywhere]">
    <section className="space-y-3 rounded-panel border border-border-subtle bg-surface-1 p-3">
      <h2 className="font-bold">Evidence graph</h2>
      <svg viewBox={`0 ${top} 1000 ${height}`} className="w-full" aria-label="Select evidence to inspect">
        {edges.map(e => {
          const a = lookup.get(e.source), b = lookup.get(e.target);
          if (!a || !b) return null;
          const lit = selected === a.id || selected === b.id;
          const offset = e.style === 'dashed' ? 18 : -18;
          return <path key={e.id} d={`M${a.x} ${a.y+offset} L${b.x} ${b.y+offset}`}
            strokeWidth={lit ? 8 : 4} className={lit ? 'stroke-accent' : 'stroke-ink-secondary/50'}
            strokeDasharray={e.style === 'dashed' ? '16 12' : undefined}><title>{e.label}</title></path>;
        })}
        {nodes.map(n => <g key={n.id} role="button" tabIndex={0} aria-pressed={selected === n.id}
          aria-label={n.label} className="cursor-pointer" transform={`translate(${n.x} ${n.y})`}
          onClick={() => select(n.id)} onKeyDown={e => {
            if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); select(n.id); }
          }}>
          <rect x="-147" y="-67" width="294" height="134" rx="18" strokeWidth={selected === n.id ? 9 : 4}
            className={(selected === n.id ? 'fill-accent-soft ' : 'fill-surface-2 ') +
              (n.severity === 'high' ? 'stroke-danger' : n.severity === 'warn' ? 'stroke-warning' : 'stroke-accent')} />
          <text textAnchor="middle" y="14" fontSize="40" fontWeight="600" fill="currentColor">{n.label}</text>
        </g>)}
      </svg>
      <p className="text-xs text-ink-secondary">Solid = Verified in file · Dashed = Inferred from encoding</p>
      {active && <div aria-live="polite" className="space-y-1 rounded-control bg-surface-2 p-3">
        <strong>{active.label}</strong> <Confidence value={active.confidence} />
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
