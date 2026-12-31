import { useLanguage } from '../../i18n';
import { LanguagePicker } from '../../i18n/LanguagePicker';
import { Menu, Moon, PanelLeftClose, PanelLeftOpen, Search, Sun, X } from 'lucide-react';
import { ToolLinks, UtilityFooter } from './ToolLinks';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { tool, type PageId } from '../../config/tools';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import { AiModelsDrawer, ModelTrigger } from '../common/AiModelsDrawer';
import { Dropzone } from '../common/Dropzone';
import { CommandPalette, Modal } from './CommandPalette';

const utility = 'flex size-9 items-center justify-center rounded-table hover:bg-surface-2';

export function paletteShortcut(event: Pick<KeyboardEvent, 'ctrlKey' | 'metaKey' | 'key' | 'preventDefault'>) {
  if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 'k') return false;
  event.preventDefault();
  return useWorkspaceStore.getState().batch.length === 0;
}

export function Navbar({ children }: { children: ReactNode }) {
  const { t } = useLanguage();
  const page = useWorkspaceStore(s => s.page);
  const navigate = useWorkspaceStore(s => s.navigate);
  const collapsed = useWorkspaceStore(s => s.collapsed);
  const configure = useWorkspaceStore(s => s.configure);
  const theme = useWorkspaceStore(s => s.theme);
  const toggle = useWorkspaceStore(s => s.toggleTheme);
  const preview = useWorkspaceStore(s => s.previewUrl);
  const clear = useWorkspaceStore(s => s.clearImage);
  const [modal, open] = useState<'search' | 'menu' | null>(null);
  const imageTrigger = useRef<HTMLElement>(null);
  const close = () => open(null);
  const go = useCallback((id: PageId) => { open(null); navigate(id); }, [navigate]);
  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if (paletteShortcut(event)) open(value => value === 'search' ? null : 'search');
    }
    const desktop = matchMedia('(min-width: 1024px)');
    const resize = () => open(value => value === 'menu' ? null : value);
    desktop.addEventListener('change', resize);
    window.addEventListener('keydown', shortcut);
    return () => {
      desktop.removeEventListener('change', resize);
      window.removeEventListener('keydown', shortcut);
    };
  }, []);

  function sidebar(mobile: boolean) {
    const rail = collapsed && !mobile;
    const action = mobile ? 'Close menu' : rail ? 'Expand sidebar' : 'Collapse sidebar';
    const Toggle = mobile ? X : rail ? PanelLeftOpen : PanelLeftClose;
    return <nav aria-label="Vajrapix" className="flex h-dvh flex-col gap-3 bg-surface-1 px-2 pb-3 text-[13px]">
      <header className={'flex items-center justify-between px-1 ' + (rail ? 'flex-col pt-3' : 'min-h-15')}>
        <button aria-label={'Vajrapix ' + t('Home')} onClick={() => go('home')} className="flex items-center gap-2 text-xl font-bold tracking-tight">
          <img src="/logo-mark.svg" alt="" className="size-8" />{!rail && 'vajrapix'}
        </button>
        <button className={utility} title={t(action)} aria-label={t(action)}
          onClick={() => mobile ? close() : configure({ collapsed: !collapsed })}><Toggle size={18} /></button>
      </header>
      <button title={t('Search tools') + ' (Ctrl+K)'} aria-label={t('Search tools') + ' (Ctrl+K)'} onClick={() => open('search')}
        className="flex min-h-10 items-center justify-center gap-2 rounded-table border border-border-subtle px-3 text-ink-secondary hover:bg-surface-0">
        <Search size={16} />{!rail && <>{t('Search tools')} <kbd className="ms-auto rounded bg-surface-2 px-1 text-xs">Ctrl K</kbd></>}
      </button>
      <ToolLinks page={page} rail={rail} go={go} />
      <UtilityFooter page={page} rail={rail} go={go} />
    </nav>;
  }

  return <>
    <div className={'sticky top-0 hidden h-dvh shrink-0 border-e border-border-subtle lg:block ' + (collapsed ? 'w-16' : 'w-[232px]')}>
      {modal !== 'menu' && sidebar(false)}
    </div>
    <div className="flex min-w-0 flex-1 flex-col">
      <header className="xl:sticky xl:top-0 z-30 flex min-h-15 flex-wrap items-center gap-2 border-b border-border-subtle bg-surface-0 px-5 py-2 lg:px-8">
        <button aria-label={t('Open menu')} className={utility + ' lg:hidden'} onClick={() => open('menu')}><Menu size={20} /></button>
        <h1 className="me-auto text-sm font-bold">
          {(page === 'ai' || page === 'graph') && <span className="hidden font-medium text-ink-muted xl:inline">{t('Inspector')} / </span>}
          {t(tool(page).label)}
        </h1>
        {preview && <div className="order-last flex w-full flex-wrap items-center gap-1 sm:order-none sm:w-auto">
          <details className="relative" onKeyDown={e => {
            if (e.key === 'Escape' && e.currentTarget.open) {
              e.preventDefault();
              e.currentTarget.open = false;
              imageTrigger.current?.focus();
            }
          }} onBlur={e => {
            if (!e.currentTarget.contains(e.relatedTarget)) e.currentTarget.open = false;
          }}>
            <summary ref={imageTrigger} className="cursor-pointer rounded-control border border-border-subtle bg-surface-1 px-3 py-2 text-sm font-semibold">{t('Open image')}</summary>
            <div className="absolute start-0 top-full z-40 mt-1 grid w-60 gap-2 rounded-panel border border-border-subtle bg-surface-1 p-3 shadow-lg"
              onClick={e => { if ((e.target as Element).closest('button')) e.currentTarget.closest('details')!.open = false; }}>
              <Dropzone className="inline-flex bg-surface-1">{t('Choose image')}</Dropzone>
            </div>
          </details>
          <button title={t('Clear images')} aria-label={t('Clear images')} className={utility} onClick={clear}><X size={16} /></button>
        </div>}
        <ModelTrigger />
        <button onClick={() => go('privacy')} title={t('0 B Photo Uploaded · Local')}
          className="flex items-center gap-2 rounded-full bg-accent-soft px-3 py-2 font-mono text-[11px]">
          <span className="size-2 rounded-full bg-accent" />
          <span className="hidden xl:inline">{t('0 B Photo Uploaded · Local')}</span><span className="xl:hidden">{t('Local')}</span>
        </button>
        <LanguagePicker />
        <button className="grid h-11 place-items-center" role="switch" aria-checked={theme === 'dark'} aria-label={t('Dark theme')} onClick={toggle}>
          <span className="rocker"><span>{theme === 'light' ? <Sun size={14} /> : <Moon size={14} />}</span></span>
        </button>
      </header>
      {children}
    </div>
    <AiModelsDrawer />
    {modal === 'menu' && <Modal drawer label={t('Navigation')} close={close}>{sidebar(true)}</Modal>}
    {modal === 'search' && <CommandPalette go={go} close={close} />}
  </>;
}
