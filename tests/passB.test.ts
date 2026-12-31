import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, it, vi } from 'vitest';
import { App } from '../src/App';
import { ImageTray } from '../src/components/common/ImageTray';
import { paletteShortcut } from '../src/components/layout/Navbar';
import { ForensicsView } from '../src/features/forensics/ForensicsView';
import type * as WorkspaceModule from '../src/store/useWorkspaceStore';
import type * as ButtonModule from '../src/components/common/ActionButton';
import { useWorkspaceStore as store } from '../src/store/useWorkspaceStore';

// Server rendering normally reads Zustand's startup snapshot. Render the current test session.
vi.mock('../src/store/useWorkspaceStore', async importOriginal => {
  const original = await importOriginal<typeof WorkspaceModule>();
  const workspace = original.useWorkspaceStore;
  type State = ReturnType<typeof workspace.getState>;
  const read = (selector?: (state: State) => unknown) =>
    selector ? selector(workspace.getState()) : workspace.getState();
  return { ...original, useWorkspaceStore: Object.assign(read, workspace) };
});

const actions = vi.hoisted(() => new Map<string, () => void>());
vi.mock('../src/components/common/ActionButton', async importOriginal => {
  const original = await importOriginal<typeof ButtonModule>();
  return { ActionButton(props: Parameters<typeof original.ActionButton>[0]) {
    if (typeof props.children === 'string' && !props.disabled && props.onClick) {
      actions.set(props.children, props.onClick as () => void);
    }
    return createElement(original.ActionButton, props);
  } };
});

afterEach(() => {
  store.setState(store.getInitialState());
  actions.clear();
  vi.unstubAllGlobals();
});

it('F2 routes the Forensics shortcut to the AI subpage', () => {
  store.getState().navigate('forensics');
  renderToStaticMarkup(createElement(ForensicsView));
  actions.get('AI Detection ↗')?.();
  expect(store.getState()).toMatchObject({ page: 'ai', activeTab: 'inspector' });
});

it('F3 consumes Ctrl/Cmd+K without opening the palette until the batch closes', () => {
  const files = ['a.png', 'b.png'].map(name => new File([], name));
  store.getState().setBatch(files);
  const event = { key: 'k', ctrlKey: true, metaKey: false, preventDefault: vi.fn() };
  expect(paletteShortcut(event)).toBe(false);
  expect(paletteShortcut({ ...event, ctrlKey: false, metaKey: true })).toBe(false);
  expect(event.preventDefault).toHaveBeenCalledTimes(2);
  expect(store.getState().batch).toBe(files);
  store.getState().setBatch([]);
  expect(paletteShortcut(event)).toBe(true);
});

it.each(['privacy', 'settings', 'contact'] as const)('F4 displays drop errors on %s', page => {
  vi.stubGlobal('window', { navigator: {} });
  store.setState({ page, error: 'Unsupported file type.' });
  const html = renderToStaticMarkup(createElement(App));
  expect(html).toContain('role="alert"');
  expect(html).toContain('Unsupported file type.');
  expect(html).toContain('Dismiss error');
});

it('F5 removes the stack and its expansion control but keeps image navigation', () => {
  store.setState({ layers: false, history: [{
    previewUrl: 'blob:sample', originalBuffer: new ArrayBuffer(0), dimensions: { width: 1, height: 1 },
    file: null, name: 'sample.png', mimeType: 'image/png', sizeBytes: 0, redaction: null,
  }] });
  const render = () => renderToStaticMarkup(createElement(ImageTray, { zoomed: false, children: null }));
  const flat = render();
  expect(flat).toContain('Next image');
  expect(flat).not.toMatch(/deck-layer|aria-expanded/);
  store.setState({ layers: true });
  expect(render()).toContain('deck-layer');
  expect(render()).toMatch(/image-deck[^]*<\/button><\/div><div role="slider"[^>]*jog-wheel/);
  expect(flat).not.toContain('jog-wheel');
  expect(render()).toContain('aria-expanded="true"');
});
