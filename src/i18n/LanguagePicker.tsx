import { Check, Globe } from 'lucide-react';
import { useId, useLayoutEffect, useRef, useState } from 'react';
import { changeLanguage, languages, useLanguage, type Locale } from './index';

const codes = Object.keys(languages) as Locale[];

export function LanguagePicker() {
  const { locale, t } = useLanguage();
  const [index, move] = useState<number | null>(null);
  const [failed, fail] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const id = useId();
  const active = codes.indexOf(locale);
  const open = index !== null;

  useLayoutEffect(() => {
    if (index === null || !menu.current) return;
    const panel = menu.current;
    const rect = panel.getBoundingClientRect();
    const offset = Math.min(0, innerWidth - rect.right - 8) + Math.max(0, 8 - rect.left);
    panel.style.translate = offset + 'px';
    panel.querySelectorAll('button')[index]?.focus();
    return () => { panel.style.translate = ''; };
  }, [index]);

  function close() {
    move(null);
    trigger.current?.focus();
  }

  return <div className="relative text-sm" onBlur={event => {
    if (!event.currentTarget.contains(event.relatedTarget)) move(null);
  }} onKeyDown={event => {
    if (event.key === 'Escape' && open) close();
    else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      const delta = event.key === 'ArrowDown' ? 1 : -1;
      move(index === null ? active : (index + delta + codes.length) % codes.length);
    } else if (open && event.key === 'Home') move(0);
    else if (open && event.key === 'End') move(codes.length - 1);
    else return;
    event.preventDefault();
    event.stopPropagation();
  }}>
    <button ref={trigger} type="button" aria-haspopup="menu" aria-expanded={open}
      aria-controls={open ? id : undefined} aria-label={t('Language') + ' · ' + languages[locale]}
      onClick={() => move(open ? null : active)}
      className="flex items-center gap-1.5 rounded-full border border-border-subtle bg-surface-1 px-3 py-2 text-xs font-semibold hover:bg-surface-2">
      <Globe size={15}/>{locale.toUpperCase()}
    </button>
    {open && <div id={id} ref={menu} role="menu" aria-label={t('Language')}
      className="absolute end-0 top-full z-50 mt-2 max-h-[55dvh] w-52 overflow-y-auto rounded-panel border border-border-subtle bg-surface-1 p-1.5 shadow-xl">
      {codes.map((code, i) => <button key={code} type="button" role="menuitemradio"
        aria-checked={locale === code} tabIndex={index === i ? 0 : -1}
        className="flex w-full items-center gap-2 rounded-control px-3 py-2 text-start hover:bg-surface-2 focus:bg-accent-soft"
        onClick={() => {
          close();
          fail(false);
          void changeLanguage(code).catch(() => fail(true));
        }}>
        <bdi lang={code}>{languages[code]}</bdi>
        <span className="font-mono text-xs text-ink-secondary">· {code.toUpperCase()}</span>
        {locale === code && <Check size={16} className="ms-auto text-accent"/>}
      </button>)}
    </div>}
    {failed && <p role="alert" className="absolute end-0 z-50 w-44 rounded-control bg-surface-1 p-2 text-danger">{t('Language unavailable offline. Try again online.')}</p>}
  </div>;
}
