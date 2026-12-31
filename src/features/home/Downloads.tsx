import { useState } from 'react';
import { Download, Monitor, Smartphone, X } from 'lucide-react';
import { Modal } from '../../components/layout/CommandPalette';
import { useLanguage } from '../../i18n';
import { isNative } from '../../lib/nativeBridge';
import { checksums, downloads, latest, releaseVersion } from '../../site';

export function Downloads() {
  const [open, setOpen] = useState(false);
  const { t } = useLanguage();
  if (isNative()) return null;
  return <>
    <button className="inline-flex items-center gap-2 rounded-control border border-border-ink bg-surface-1 px-4 py-2 text-sm font-semibold tactile-press-sm hover:bg-surface-2"
      onClick={() => setOpen(true)}><Download size={16}/>{t('native.get')}</button>
    {open && <DownloadModal close={() => setOpen(false)}/>}
  </>;
}

export function DownloadModal({ close }: { close: () => void }) {
  const { t } = useLanguage();
  return <Modal label={t('native.get')} close={close}>
    <div className="max-h-[78dvh] space-y-4 overflow-y-auto p-5 text-sm sm:p-7">
      <div className="flex items-center justify-between">
        <h2 className="text-2xl font-bold tracking-tight">{t('native.get')}</h2>
        <button aria-label={t('Dismiss')} className="p-2" onClick={close}><X size={18}/></button>
      </div>
      <p className="font-mono text-xs">{t('native.trust')}</p>
      <ul className="divide-y divide-border-subtle border-y border-border-subtle">
        {downloads(navigator.userAgent).map(({ platform, recommended, assets }) => {
          const Icon = platform === 'Android' ? Smartphone : Monitor;
          return <li key={platform} className="flex flex-wrap items-center justify-between gap-2 py-3">
            <div className="flex flex-wrap items-center gap-2 font-semibold"><Icon size={16}/>{platform}
              {recommended && <span className="rounded-full bg-accent-soft px-2 py-1 text-xs">{t('Recommended')}</span>}
            </div>
            <div className="flex flex-wrap gap-2">{!assets.length && <span className="text-ink-secondary">{t('native.soon')}</span>}{assets.map(({ label, url }) =>
              <a key={label} href={url} download rel="noreferrer" aria-label={platform + ' ' + label}
                className="rounded-control border border-border-subtle px-3 py-2 font-mono text-xs hover:bg-surface-2">{label}</a>)}</div>
          </li>;
        })}
      </ul>
      <div className="flex flex-wrap justify-between gap-2">
        <a href={checksums} download rel="noreferrer" className="font-mono underline">SHA256SUMS.txt</a>
        <a href={latest} target="_blank" rel="noopener noreferrer" className="underline">{t('native.releases')} · v{releaseVersion}</a>
      </div>
      <details className="space-y-2 text-ink-secondary">
        <summary className="cursor-pointer font-semibold text-ink-primary">{t('native.notes')}</summary>
        <p>{t('native.verify')}</p><p>{t('native.prompts')}</p>
      </details>
    </div>
  </Modal>;
}
