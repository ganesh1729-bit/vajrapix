import { useLanguage } from '../../i18n';
import { memo, useEffect, useState } from 'react';
import { Star } from 'lucide-react';
import { tool, tools, type PageId } from '../../config/tools';

type List = 'recent' | 'favorites';
export function readTools(list: List): PageId[] {
  try {
    const ids: unknown = JSON.parse(localStorage.getItem('vajrapix.' + list) ?? '[]');
    if (Array.isArray(ids)) return [...new Set(ids.filter((id): id is PageId =>
      tools.some(t => t.id === id && t.category === 'Tools')))].slice(0, list === 'recent' ? 5 : tools.length);
  } catch { /* Storage can be disabled. */ }
  return [];
}

export function updateTools(list: List, ids: PageId[], id: PageId) {
  if (tool(id).category !== 'Tools') return ids;
  const rest = ids.filter(value => value !== id);
  const next = list === 'recent' ? [id, ...rest].slice(0, 5) : ids.includes(id) ? rest : [...ids, id];
  try { localStorage.setItem('vajrapix.' + list, JSON.stringify(next)); } catch { /* Session only. */ }
  return next;
}

interface Props { page: PageId; rail: boolean; go: (id: PageId) => void }
function follow(e: React.MouseEvent, go: Props['go'], id: PageId) {
  if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
  e.preventDefault();
  go(id);
}

export function UtilityFooter({ page, rail, go }: Props) {
  const { label: translate } = useLanguage();
  return <footer className={'flex flex-wrap items-center justify-around gap-x-1 text-center border-t border-border-subtle pt-2 text-xs text-ink-muted ' +
    (rail ? 'flex-col text-[11px]' : '')}>
    {tools.filter(t => t.category === 'Pages' && t.id !== 'home').map(t =>
      <a key={t.id} href={t.route} aria-current={page === t.id ? 'page' : undefined}
        className="grid min-h-7 place-items-center hover:text-ink-primary aria-current:font-bold aria-current:text-ink-primary"
        onClick={e => follow(e, go, t.id)}>{translate(t.label)}</a>)}
  </footer>;
}

export const ToolLinks = memo(function ToolLinks({ page, rail, go }: Props) {
  const { t } = useLanguage();
  const [recent, setRecent] = useState(() => readTools('recent'));
  const [favorites, pin] = useState(() => readTools('favorites'));
  useEffect(() => {
    if (tool(page).category === 'Tools' && recent[0] !== page) setRecent(updateTools('recent', recent, page));
  }, [page, recent]);

  function link(item: typeof tools[number], shortcut = false) {
    const active = page === item.id;
    const starred = favorites.includes(item.id);
    return <div key={item.id} className={'group flex items-center rounded-table hover:bg-surface-2 ' +
      (active ? 'bg-surface-2 font-bold' : 'font-medium')}>
      <a href={item.route} title={t(item.label)} aria-label={t(item.label)} aria-current={active && !shortcut ? 'page' : undefined}
        onClick={e => follow(e, go, item.id)}
        className={'flex min-h-10 min-w-0 flex-1 items-center gap-2 p-1 ' + (rail ? 'justify-center' : '')}>
        <span className={'tool-icon grid size-7 shrink-0 place-items-center rounded-table bg-current/10 ' + item.color}>
          <item.icon size={17} />
        </span>
        {!rail && t(item.label)}
      </a>
      {!rail && item.category === 'Tools' && <button aria-label={t('Favorites') + ' · ' + t(item.label)} aria-pressed={starred}
        onClick={() => pin(updateTools('favorites', favorites, item.id))}
        className={'grid size-7 shrink-0 place-items-center rounded-table text-ink-muted hover:text-ink-primary ' +
          (starred ? 'text-warning' : active ? '' : 'lg:opacity-0 group-hover:opacity-100 group-focus-within:opacity-100')}>
        <Star size={14} fill={starred ? 'currentColor' : 'none'} />
      </button>}
    </div>;
  }
  return <div className="editorial-scroll flex-1 space-y-1 overflow-y-auto p-1">
    {link(tool('home'))}
    {!rail && [recent, favorites].map((ids, i) => <details key={i}>
      <summary className="cursor-pointer px-2 py-1.5 text-xs font-medium text-ink-secondary hover:text-ink-primary">
        {i ? t('Favorites') : t('Recent')} <span className="float-end font-mono">{ids.length}</span>
      </summary>
      {ids.length ? ids.map(id => link(tool(id), true)) : <p className="px-2 py-1 text-xs text-ink-muted">
        {i ? t('Star a tool to pin it here.') : t('No tools used yet.')}</p>}
    </details>)}
    <h2 className={rail ? 'sr-only' : 'px-2 pt-3 pb-1 text-[10px] font-bold uppercase tracking-widest text-ink-muted'}>{t('Tools')}</h2>
    {tools.filter(t => t.category === 'Tools').map(item => link(item))}
  </div>;
});
