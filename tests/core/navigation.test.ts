import { describe, expect, it, vi } from 'vitest';
import { currentPage, listenHistory, pushPage } from '../../src/core/navigation/router';
import { searchTools, tools } from '../../src/config/tools';
import { capabilities } from '../../src/features/pages/capabilities';

function fakeBrowser(path: string) {
  const location = new URL(path, 'https://example.test');
  const change = (_state: unknown, _title: string, url: string) => { location.href = new URL(url, location).href; };
  const history = { pushState: vi.fn(change), replaceState: vi.fn(change) };
  const events = new EventTarget();
  const browser = Object.assign(events, { location, history }) as unknown as Window;
  return { browser, history, location, events };
}

describe('History navigation', () => {
  it('pushes each route once and follows popstate without adding entries', () => {
    const { browser, history, location, events } = fakeBrowser('/');
    const visit = vi.fn();
    const stop = listenHistory(visit, browser);
    for (const page of tools) {
      pushPage(page.id, browser);
      pushPage(page.id, browser);
      expect(location.pathname).toBe(page.route);
      expect(currentPage(browser)).toBe(page.id);
    }
    location.pathname = '/inspector/graph';
    events.dispatchEvent(new Event('popstate'));
    expect(visit).toHaveBeenCalledWith('graph');
    expect(history.pushState).toHaveBeenCalledTimes(tools.length - 1);
    stop();
    events.dispatchEvent(new Event('popstate'));
    expect(visit).toHaveBeenCalledTimes(1);
  });

  it('replaces legacy URLs in place and preserves other parameters', () => {
    const { browser, location, history } = fakeBrowser('/?tab=sanitizer&demo=1#details');
    expect(currentPage(browser)).toBe('sanitizer');
    expect(location.href).toBe('https://example.test/sanitizer?demo=1#details');
    expect(history.replaceState).toHaveBeenCalledOnce();
    expect(history.pushState).not.toHaveBeenCalled();
  });
});

describe('CommandPalette search', () => {
  it('matches keywords, nested tools, routes and pages', () => {
    expect(searchTools('  ')).toHaveLength(tools.length);
    expect(searchTools('LSB hidden').map(item => item.id)).toEqual(['watermark']);
    expect(searchTools('/inspector/ai')[0]?.id).toBe('ai');
    expect(searchTools('gps MAP')[0]?.id).toBe('graph');
    expect(searchTools('theme')[0]?.id).toBe('settings');
    expect(searchTools('nonexistent')).toEqual([]);
  });
});

describe('PrivacyView capability checks', () => {
  it('rejects silent PNG fallback and handles disabled encoding', () => {
    const browser = {
      navigator: { gpu: {}, serviceWorker: {} }, Worker: class {}, crypto: { subtle: {} },
      document: { createElement: () => ({ toDataURL: (type: string) =>
        type === 'image/webp' ? 'data:image/webp;base64,' : 'data:image/png;base64,' }) },
    };
    const probe = () => capabilities(browser as unknown as Window & typeof globalThis);
    expect(probe()).toEqual({
      WebGPU: true, 'Web Workers': true, OffscreenCanvas: false, 'Web Crypto': true,
      'WebP Encoding': true, 'AVIF Encoding': false, 'File System Access': false, 'Offline Service Worker': true,
    });
    browser.document.createElement = () => { throw new Error('disabled'); };
    expect(probe()['WebP Encoding']).toBe(false);
  });
});
