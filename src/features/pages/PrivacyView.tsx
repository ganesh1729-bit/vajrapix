import { useLanguage } from '../../i18n';
import { useState } from 'react';
import { CheckCircle2, CircleMinus, ShieldCheck } from 'lucide-react';
import guide from '../../../docs/PRIVACY.md?raw';
import { useAiStore } from '../../store/useAiStore';
import { capabilities } from './capabilities';

const [intro, ...sections] = guide.replaceAll('\r', '').trim().split(/^## /m);
const filter = '-domain:localhost';

function NetworkFilter() {
  const { t } = useLanguage();
  const [status, setStatus] = useState('');
  return <div className="flex flex-wrap items-center gap-3">
    <code className="rounded-control bg-surface-2 p-2 select-all">{filter}</code>
    <button className="font-bold text-accent underline" onClick={async () => {
      try { await navigator.clipboard.writeText(filter); setStatus('Copied'); }
      catch { setStatus('Select the filter and copy it manually.'); }
    }}>{t('Copy filter')}</button>
    <span role="status">{status}</span>
  </div>;
}

function CacheControl() {
  const { t } = useLanguage();
  const busy = useAiStore(s => s.busy);
  const [status, setStatus] = useState('');
  return <div className="flex flex-wrap items-center gap-3">
    <button className="rounded-control border border-border-subtle bg-surface-1 px-4 py-3 font-semibold" disabled={!!busy}
      onClick={async () => {
        setStatus('Clearing…');
        await useAiStore.getState().clearModelCache();
        setStatus(useAiStore.getState().error ?? 'Catalog cache cleared. Run a model to download it again.');
      }}>{t('Clear All Cached Models')}</button>
    <span role="status">{status}</span>
  </div>;
}

// The shared guide uses only paragraphs and three-column Markdown tables.
// Render every cell as text, including any code-like content.
function Block({ text }: { text: string }) {
  if (!text.includes('\n--- |')) return <p>{text}</p>;
  const [head, , ...rows] = text.split('\n');
  return <div className="overflow-x-auto rounded-table border border-border-subtle">
    <table className="w-full min-w-[36rem] text-start text-sm leading-relaxed">
      <thead className="bg-surface-2"><tr>{head?.split(' | ').map(cell =>
        <th key={cell} scope="col" className="p-3">{cell}</th>)}</tr></thead>
      <tbody>{rows.map(row => {
        const [name, ...cells] = row.split(' | ');
        return <tr key={name} className="border-t border-border-subtle align-top">
          <th scope="row" className="w-1/4 p-3 font-semibold [overflow-wrap:anywhere]">{name}</th>
          {cells.map(cell => <td key={cell} className="p-3 text-ink-secondary">{cell}</td>)}
        </tr>;
      })}</tbody>
    </table>
  </div>;
}

export function PrivacyView() {
  const { t, label: translate } = useLanguage();
  const checks = typeof window === 'undefined' ? {} : capabilities(window);
  return <>
    <section className="terminal space-y-4">
      <div className="flex items-center gap-2 font-semibold tracking-wide text-signal">
        <ShieldCheck size={22} /> {t('0 BYTES UPLOADED')}
      </div>
      <h2 className="font-sans text-3xl font-bold tracking-tight text-white sm:text-4xl">{t('Your files stay on this device')}</h2>
      <p className="max-w-prose text-sm leading-relaxed">{translate(intro?.split('\n\n')[1] ?? '')}</p>
    </section>
    <section>
      <h2>{t('Privacy engineering')}</h2>
      {sections.map((part, i) => {
        const [title, ...blocks] = part.trim().split(/\n\n+/);
        return <details key={title} open={i === 0} className="border-t border-border-subtle">
          <summary className="py-4 font-semibold marker:text-accent">
            <span className="mx-2 font-mono text-xs text-accent">0{i+1}</span>{translate(title ?? "")}
          </summary>
          <div className="space-y-4 pb-5 text-sm">
            {blocks.map(block => <Block key={block} text={block} />)}
            {title?.startsWith('Memory') && <CacheControl />}
            {title?.startsWith('Verify') && <NetworkFilter />}
          </div>
        </details>;
      })}
    </section>
    <section>
      <h2>{t('Browser Capabilities')}</h2>
      <p>{t('These local checks show browser support. Some tools also require permission or compatible hardware.')}</p>
      <ul className="mt-4 grid gap-x-6 lg:grid-cols-2">
        {Object.entries(checks).map(([label, supported]) =>
          <li key={label} className="flex items-center gap-2 border-t border-border-subtle py-2.5">
            {supported ? <CheckCircle2 size={16} className="shrink-0 text-accent" /> : <CircleMinus size={16} className="shrink-0" />}
            {label}<span className="ms-auto font-mono text-xs text-ink-secondary">{supported ? t('Available') : t('Unavailable')}</span>
          </li>)}
      </ul>
    </section>
  </>;
}
