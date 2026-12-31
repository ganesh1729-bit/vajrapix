import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, it, vi } from 'vitest';
import Home from '../src/features/home/Home';
import { changeLanguage, initialLocale, languages } from '../src/i18n';
import english from '../src/i18n/locales/en.json';

const codes = Object.keys(languages).filter(code => code !== 'en');
const tokens = (text: string) => text.match(/{{\w+}}/g)?.sort() ?? [];

it.each(codes)('has complete translations and matching placeholders for %s', code => {
  const pack: Record<string, string> = JSON.parse(readFileSync('src/i18n/locales/locale-' + code + '.json', 'utf8'));
  expect(Object.keys(pack).sort()).toEqual(Object.keys(english).sort());
  for (const [key, text] of Object.entries(english)) {
    expect(text.trim()).not.toBe('');
    expect(pack[key]!.trim(), key).not.toBe('');
    expect(tokens(pack[key]!), key).toEqual(tokens(text));
  }
});

afterEach(() => vi.unstubAllGlobals());

it('detects regional preferences and respects a saved choice across renders', async () => {
  const saved = new Map<string, string>();
  const root = { lang: '', dir: '' };
  vi.stubGlobal('document', { documentElement: root });
  vi.stubGlobal('localStorage', { getItem: saved.get.bind(saved), setItem: saved.set.bind(saved) });
  vi.stubGlobal('navigator', { language: 'pt-BR' });
  expect(initialLocale()).toBe('pt');
  vi.stubGlobal('navigator', { language: 'it-IT' });
  expect(initialLocale()).toBe('en');
  const render = () => renderToStaticMarkup(createElement(Home));
  try {
    await changeLanguage('ar');
    expect(render()).toContain('أفلت صورة هنا');
    expect(render()).not.toContain('Open Tool');
    expect(root).toEqual({ lang: 'ar', dir: 'rtl' });
    expect(saved.get('vajrapix.language')).toBe('ar');
    expect(initialLocale()).toBe('ar');
    await changeLanguage('en');
    expect(root).toEqual({ lang: 'en', dir: 'ltr' });
    expect(saved.get('vajrapix.language')).toBe('en');
    expect(render()).toContain('Drop an image here');
  } finally {
    await changeLanguage('en', false);
  }
});

it('builds live-update headers and a revisioned offline shell without lazy locales or tools', async () => {
  if (!existsSync('dist/sw.js') || !readdirSync('dist/assets').some(file => file.startsWith('locale-'))) {
    const { build } = await import('vite');
    await build({ logLevel: 'error' });
  }
  const files = readdirSync('dist/assets').filter(file => file.startsWith('locale-'));
  expect(files).toHaveLength(8);
  for (const code of codes) {
    expect(files.some(file => new RegExp('^locale-' + code + '-[\\w-]{8}\\.js$').test(file))).toBe(true);
  }
  const sw = readFileSync('dist/sw.js', 'utf8');
  const rules = readFileSync('dist/_headers', 'utf8').replaceAll('\r', '').trim().split(/\n\n+/);
  for (const path of ['/', '/index.html', '/sw.js', '/registerSW.js', '/manifest.webmanifest', '/assets/*']) {
    const policy = path === '/assets/*' ? 'public, max-age=31536000, immutable' : 'no-cache, no-store, must-revalidate';
    expect(rules).toContain(path + '\n  ! Cache-Control\n  Cache-Control: ' + policy);
  }
  for (const method of ['skipWaiting()', 'clientsClaim()', 'cleanupOutdatedCaches()']) {
    expect(sw).toContain(method);
  }
  expect(sw).toContain('createHandlerBoundToURL("/index.html")');
  const precache = sw.match(/precacheAndRoute\(\[([\s\S]*?)\],/)?.[1];
  expect(precache).toMatch(/url:"index\.html",revision:"[\da-f]+"/);
  expect(precache).toContain('workbox-window');
  expect(precache).not.toMatch(/locale-|worker\.min|\.worker-|pdfkit|ort-wasm|onnx|tesseract|c2pa|three-|View-|\.wasm|\.mp4|\.webm\b/i);
  expect(sw).toContain('CacheFirst');
  expect(sw).toContain('vajrapix-tools');
}, 120_000);
