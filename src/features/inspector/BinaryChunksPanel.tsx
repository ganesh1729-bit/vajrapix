import { useLanguage } from '../../i18n';
import type { InspectResult, PixelStats } from '../../types/metadata';

const fills = ['bg-signal', 'bg-caution', 'bg-leak', 'bg-blue-signal', 'bg-value', 'bg-accent', 'bg-ink-muted'];
const channels = [['r', 'text-leak'], ['g', 'text-signal'], ['b', 'text-blue-signal']] as const;

function Histogram({ stats }: { stats: PixelStats }) {
  const { histogram, megapixels, aspectRatio, hasAlpha } = stats;
  const peak = Math.log1p(Math.max(1, ...histogram.r, ...histogram.g, ...histogram.b));
  return (
    <details>
      <summary className="py-2">RGB histogram · {megapixels.toFixed(2)} MP · {aspectRatio} · {hasAlpha ? 'Transparency' : 'Opaque'}</summary>
      <svg viewBox="0 0 256 72" role="img" aria-label="Log pixel counts by channel, dark to bright" className="w-full">
        {channels.map(([key, color]) =>
          <polyline key={key} fill="none" stroke="currentColor" className={color}
            points={histogram[key].map((n, x) => x + ',' + (70 - 68 * Math.log1p(n) / peak)).join(' ')} />)}
      </svg>
      <p className="flex justify-between">
        <span>0</span>
        <span>{channels.map(([key, color]) => <span key={key} className={color}> {key.toUpperCase()} </span>)} · log scale</span>
        <span>255</span>
      </p>
    </details>
  );
}

export function BinaryChunksPanel({ report }: { report: InspectResult }) {
  const { t } = useLanguage();
  const { evidence: { anatomy, jpeg }, metadata, stats } = report;
  return (
    <section className="terminal space-y-2">
      <h2 className="font-semibold text-signal">{t('COMPRESSION & BINARY ANATOMY')}</h2>
      {jpeg?.bpp && <p>{jpeg.bpp.toFixed(2)} bits/pixel · {jpeg.compressionRatio?.toFixed(1)}:1 vs uncompressed</p>}
      <div className="flex h-4" aria-hidden="true">
        {anatomy.map(({label, bytes}, i) =>
          <span key={label} className={fills[i]} style={{ width: 100 * bytes / metadata.fileSizeBytes + '%' }} />)}
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-2 border-b border-signal/30 pb-4">
        {anatomy.map(({label, bytes}, i) =>
          <span key={label}><span className={'inline-block size-2 ' + fills[i]} /> {label} {bytes.toLocaleString()} B</span>)}
      </div>
      {stats && <Histogram stats={stats} />}
      {jpeg?.tables.map(({id, values}, i) =>
        <details key={i}>
          <summary className="py-2">[DQT] Table {id} · zigzag order</summary>
          <div className="grid grid-cols-8 gap-y-2 text-right">
            {values.map((v,k) => <span key={k}>{v}</span>)}
          </div>
        </details>)}
    </section>
  );
}
