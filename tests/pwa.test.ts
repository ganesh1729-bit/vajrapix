import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, it, vi } from 'vitest';
import { UpdateBanner } from '../src/components/common/ToastBanner';
import { clearOfflineCache, startUpdates, useUpdatePrompt } from '../src/pwa';
import { useWorkspaceStore } from '../src/store/useWorkspaceStore';

afterEach(() => {
  vi.unstubAllGlobals();
  useWorkspaceStore.setState(useWorkspaceStore.getInitialState());
  useUpdatePrompt.setState({ available: false, visible: false });
});

function setup(controlled = true) {
  const workers = Object.assign(new EventTarget(), { controller: controlled ? {} : null });
  const reload = vi.fn();
  const update = vi.fn(async () => {});
  const page = Object.assign(new EventTarget(), { visibilityState: 'visible' });
  const browser = Object.assign(new EventTarget(), { location: { reload } });
  vi.stubGlobal('document', page);
  vi.stubGlobal('window', browser);
  vi.stubGlobal('navigator', { serviceWorker: workers });
  const register = vi.fn<Parameters<typeof startUpdates>[0]>();
  startUpdates(register);
  const options = register.mock.calls[0]![0]!;
  options.onRegisteredSW!('/sw.js', { update } as unknown as ServiceWorkerRegistration);
  function activate() {
    workers.controller = {};
    workers.dispatchEvent(new Event('controllerchange'));
    options.onNeedReload!();
  }
  return { reload, activate, page, browser, update };
}

it('ignores the first claim but reloads once on a subsequent update', () => {
  const { activate, reload } = setup(false);
  activate();
  expect(reload).not.toHaveBeenCalled();
  activate();
  activate();
  expect(reload).toHaveBeenCalledTimes(1);
});

it('reloads an idle controlled tab immediately', () => {
  const { activate, reload } = setup();
  activate();
  expect(reload).toHaveBeenCalledTimes(1);
  expect(useUpdatePrompt.getState().visible).toBe(false);
});

it('checks current work at activation even on settings and respects dismissal', () => {
  const { activate, reload } = setup();
  useWorkspaceStore.setState({ page: 'settings', previewUrl: 'blob:photo' });
  activate();
  expect(useUpdatePrompt.getState().visible).toBe(true);
  const html = renderToStaticMarkup(createElement(UpdateBanner, useUpdatePrompt.getState()));
  expect(html).toContain('New version available · Refresh');
  expect(html).toContain('Reload');
  expect(html).toContain('Dismiss');
  useUpdatePrompt.setState({ visible: false });
  activate();
  expect(useUpdatePrompt.getState().visible).toBe(false);
  expect(reload).not.toHaveBeenCalled();
});

it('checks at startup and reconnect, throttling only visible resumes', () => {
  const { page, browser, update } = setup();
  const clock = vi.spyOn(performance, 'now').mockReturnValue(0);
  const change = () => page.dispatchEvent(new Event('visibilitychange'));
  page.visibilityState = 'hidden';
  change();
  expect(update).toHaveBeenCalledTimes(1);
  page.visibilityState = 'visible';
  change();
  clock.mockReturnValue(59_999);
  change();
  expect(update).toHaveBeenCalledTimes(2);
  browser.dispatchEvent(new Event('online'));
  clock.mockReturnValue(60_000);
  change();
  expect(update).toHaveBeenCalledTimes(4);
});

it('only resets shell and tool caches when online and idle', async () => {
  const origin = 'https://example.test';
  const shell = 'workbox-precache-v2-' + origin + '/';
  const remove = vi.fn();
  const unregister = vi.fn();
  const reload = vi.fn();
  const browser = { onLine: false, serviceWorker: { getRegistration: async () => ({ unregister }) } };
  vi.stubGlobal('navigator', browser);
  vi.stubGlobal('location', { origin });
  vi.stubGlobal('window', { location: { reload } });
  vi.stubGlobal('caches', { keys: async () => [shell, shell + 'other/', 'models', 'vajrapix-tools'], delete: remove });
  await clearOfflineCache();
  browser.onLine = true;
  useWorkspaceStore.setState({ previewUrl: 'blob:photo' });
  await clearOfflineCache();
  expect(unregister).not.toHaveBeenCalled();
  expect(remove).not.toHaveBeenCalled();
  useWorkspaceStore.setState({ previewUrl: null });
  await clearOfflineCache();
  expect(unregister).toHaveBeenCalledOnce();
  expect(remove.mock.calls).toEqual([[shell], ['vajrapix-tools']]);
  expect(reload).toHaveBeenCalledOnce();
});
