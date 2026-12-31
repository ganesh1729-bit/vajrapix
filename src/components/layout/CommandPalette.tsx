import { useLanguage } from '../../i18n';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Search, X } from 'lucide-react';
import { searchTools, type PageId } from '../../config/tools';

export function Modal({ children, close, label, drawer = false }: {
  children: ReactNode; close: () => void; label: string; drawer?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return <dialog ref={ref} aria-label={label} onCancel={close}
    onClick={event => { if (event.target === event.currentTarget) close(); }}
    className={'bg-surface-1 text-ink-primary backdrop:bg-black/45 shadow-xl ' + (drawer
      ? 'mobile-drawer h-dvh max-h-none w-64' : 'mx-auto mt-[12dvh] w-[min(92vw,560px)] rounded-panel')}>
    {children}
  </dialog>;
}

export function CommandPalette({ go, close }: { go: (id: PageId) => void; close: () => void }) {
  const { t, label: translate } = useLanguage();
  const [query, change] = useState('');
  const [selected, select] = useState(0);
  const results = searchTools(query, translate);
  useEffect(() => {
    document.getElementById('command-' + selected)?.scrollIntoView({ block: 'nearest' });
  }, [selected, query]);
  return <Modal label={t('Search tools')} close={close}>
    <div className="flex items-center gap-3 border-b border-border-subtle p-4">
      <Search size={18} />
      <input autoFocus aria-label={t('Search tools')} placeholder={t('Search tools') + ' (Ctrl+K)'} value={query}
        className="min-w-0 flex-1 outline-none!" onChange={e => { change(e.target.value); select(0); }}
        onKeyDown={e => {
          if (e.nativeEvent.isComposing || !results.length) return;
          if (e.key === 'Enter') go(results[selected]!.id);
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            select((selected + (e.key === 'ArrowDown' ? 1 : -1) + results.length) % results.length);
          }
        }} />
      <button aria-label={t('Close search')} onClick={close}><X size={18} /></button>
    </div>
    <div className="max-h-[60dvh] overflow-auto p-2 editorial-scroll">
      {!results.length && <p role="status" className="p-4 text-sm">{t('No matching tools or pages.')}</p>}
      {results.map(({ id, icon: Icon, color, label, shortDescription }, i) =>
        <button key={id} id={'command-' + i} onClick={() => go(id)}
          className={'flex w-full items-center gap-3 rounded-table p-3 text-start hover:bg-surface-2 ' +
            (selected === i ? 'bg-accent-soft' : '')}>
          <Icon size={19} className={color} />
          <span className="flex-1 text-sm font-semibold">{t(label)}
            <span className="block text-xs font-normal text-ink-secondary">{t(shortDescription)}</span>
          </span>
          {selected === i && <kbd>↵</kbd>}
        </button>)}
    </div>
  </Modal>;
}
