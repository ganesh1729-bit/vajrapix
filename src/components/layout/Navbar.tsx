import { Menu, Moon, PanelLeftClose, PanelLeftOpen, Search, Sun, X } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { tool, tools, type PageId } from '../../config/tools';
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
  const page = useWorkspaceStore(s => s.page);
  const navigate = useWorkspaceStore(s => s.navigate);
  const collapsed = useWorkspaceStore(s => s.collapsed);
  const configure = useWorkspaceStore(s => s.configure);
  const theme = useWorkspaceStore(s => s.theme);
  const toggle = useWorkspaceStore(s => s.toggleTheme);
  const preview = useWorkspaceStore(s => s.previewUrl);
  const clear = useWorkspaceStore(s => s.clearImage);
  const [modal, open] = useState<'search' | 'menu' | null>(null);
  const close = () => open(null);
  const go = (id: PageId) => { close(); navigate(id); };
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
    const link = (item: typeof tools[number]) => (
      <a key={item.id} href={item.route} title={item.label} aria-label={item.label}
        aria-current={item.id === page ? 'page' : undefined}
        onClick={e => {
          if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
          e.preventDefault();
          go(item.id);
        }}
        className={'flex min-h-10 items-center gap-2.5 rounded-table p-1.5 hover:bg-surface-2 ' +
          (rail ? 'justify-center ' : '') + (item.id === page ? 'bg-surface-2 font-bold' : 'font-medium')}>
        <span className={'tool-icon grid size-7 place-items-center rounded-table bg-current/10 ' + item.color}>
          <item.icon size={17} />
        </span>
        {!rail && item.label}
        {!rail && item.id === page && <span className="ml-auto mr-1 size-1.5 rounded-full bg-accent" />}
      </a>);
    return <nav aria-label="Vajrapix" className="flex h-dvh flex-col gap-3 bg-surface-1 px-2 pb-3 text-[13px]">
      <header className={'flex items-center justify-between px-1 ' + (rail ? 'flex-col pt-3' : 'min-h-15')}>
        <button aria-label="Vajrapix home" onClick={() => go('home')} className="flex items-center gap-2 text-xl font-bold tracking-tight">
          <img src="/logo-mark.svg" alt="" className="size-8" />{!rail && 'vajrapix'}
        </button>
        <button className={utility} title={action} aria-label={action}
          onClick={() => mobile ? close() : configure({ collapsed: !collapsed })}><Toggle size={18} /></button>
      </header>
      <button title="Search tools (Ctrl+K)" aria-label="Search tools (Ctrl+K)" onClick={() => open('search')}
        className="flex min-h-10 items-center justify-center gap-2 rounded-table border border-border-subtle px-3 text-ink-secondary hover:bg-surface-0">
        <Search size={16} />{!rail && <>Search tools <kbd className="ml-auto rounded bg-surface-2 px-1 text-xs">Ctrl K</kbd></>}
      </button>
      <div className="editorial-scroll flex-1 space-y-1 overflow-y-auto p-1">
        {link(tool('home'))}
        <h2 className={rail ? 'sr-only' : 'px-2 pt-4 pb-1 text-[10px] font-bold uppercase tracking-widest text-ink-muted'}>Tools</h2>
        {tools.filter(item => item.category === 'Tools').map(link)}
      </div>
      <footer className="border-t border-border-subtle px-1 pt-2">
        {tools.filter(item => item.category === 'Pages' && item.id !== 'home').map(link)}
      </footer>
    </nav>;
  }

  return <>
    <div className={'sticky top-0 hidden h-dvh shrink-0 border-r border-border-subtle lg:block ' + (collapsed ? 'w-16' : 'w-[232px]')}>
      {sidebar(false)}
    </div>
    <div className="flex min-w-0 flex-1 flex-col">
      <header className="xl:sticky xl:top-0 z-30 flex min-h-15 flex-wrap items-center gap-2 border-b border-border-subtle bg-surface-0 px-5 py-2 lg:px-8">
        <button aria-label="Open menu" className={utility + ' lg:hidden'} onClick={() => open('menu')}><Menu size={20} /></button>
        <h1 className="mr-auto text-sm font-bold">
          {(page === 'ai' || page === 'graph') && <span className="hidden font-medium text-ink-muted xl:inline">Inspector / </span>}
          {tool(page).label}
        </h1>
        {preview && <div className="order-last flex flex-wrap items-center gap-1 sm:order-none">
          <Dropzone className="inline-flex bg-surface-1">Open image</Dropzone>
          <button title="Clear images" aria-label="Clear images" className={utility} onClick={clear}><X size={16} /></button>
        </div>}
        <ModelTrigger />
        <button onClick={() => go('privacy')} title="0 B Photo Uploaded · Local"
          className="flex items-center gap-2 rounded-full bg-accent-soft px-3 py-2 font-mono text-[11px]">
          <span className="size-2 rounded-full bg-accent" />
          <span className="hidden xl:inline">0 B Photo Uploaded · Local</span><span className="xl:hidden">Local</span>
        </button>
        <button className={utility} aria-label="Toggle theme" onClick={toggle}>
          {theme === 'light' ? <Moon size={17} /> : <Sun size={17} />}
        </button>
      </header>
      {children}
    </div>
    <AiModelsDrawer />
    {modal === 'menu' && <Modal drawer label="Navigation" close={close}>{sidebar(true)}</Modal>}
    {modal === 'search' && <CommandPalette go={go} close={close} />}
  </>;
}
