import { useLanguage } from '../../i18n';
import { useEffect, useState } from 'react';

const bands = [
  { start: 0, end: 30, color: 'text-emerald-500', badge: 'bg-emerald-500/15 border-emerald-500', label: 'Likely Camera' },
  { start: 30, end: 65, color: 'text-amber-400', badge: 'bg-amber-400/15 border-amber-400', label: 'Inconclusive' },
  { start: 65, end: 100, color: 'text-red-500', badge: 'bg-red-500/15 border-red-500', label: 'Likely AI-Generated' },
] as const;

export function AiGauge({ probability }: { probability: number }) {
  const { t } = useLanguage();
  const score = Math.min(100, Math.max(0, probability * 100));
  const band = bands[score <= 30 ? 0 : score < 65 ? 1 : 2]!;
  const [angle, turn] = useState(0);
  useEffect(() => {
    const id = requestAnimationFrame(() => turn(score * 1.8));
    return () => cancelAnimationFrame(id);
  }, [score]);
  return <div className="text-center">
    <svg viewBox="0 0 320 172" className="mx-auto w-full max-w-80 font-mono" role="meter"
      aria-label="Estimated AI probability" aria-valuemin={0} aria-valuemax={100}
      aria-valuenow={Math.round(score)} aria-valuetext={Math.round(score) + '% · ' + t(band.label)}>
      {bands.map(({ start, end, color, label }) => <path key={start} className={color}
        d="M 28 150 A 132 132 0 0 1 292 150" pathLength="100" fill="none" stroke="currentColor"
        strokeWidth="15" strokeDasharray={`${end-start-0.6} 101`} strokeDashoffset={-start-0.3}>
        <title>{`${start}–${end}% · ${t(label)}`}</title>
      </path>)}
      <g style={{ transformOrigin: '160px 150px', transform: 'rotate(' + angle + 'deg)' }}
        className="motion-safe:transition-transform motion-safe:duration-700 motion-safe:ease-out">
        <path d="M 53 150 L 13 144 L 13 156 Z" className="fill-ink-primary stroke-surface-1" strokeWidth="2" />
      </g>
      <g fontSize="11" textAnchor="middle" className="fill-ink-secondary">
        <text x="28" y="167">0</text><text x="72" y="36">30</text>
        <text x="228" y="19">65</text><text x="292" y="167">100</text>
      </g>
      <text x="160" y="116" fontSize="46" fontWeight="700" textAnchor="middle" fill="currentColor" className="tabular-nums">{Math.round(score)}%</text>
      <text x="160" y="139" fontSize="11" textAnchor="middle" className="fill-ink-secondary">{t('AI ESTIMATE')}</text>
    </svg>
    <strong className={'inline-block rounded-full border px-3 py-1 text-sm ' + band.badge}>{t(band.label)}</strong>
  </div>;
}
