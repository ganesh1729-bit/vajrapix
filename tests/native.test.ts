import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, it, vi } from 'vitest';
import { DownloadModal, Downloads } from '../src/features/home/Downloads';
import { checksums, detectOS, downloads, latest } from '../src/site';
import { saveFile, watchLaunches } from '../src/lib/nativeBridge';
import { startUpdates } from '../src/pwa';

const mocks = vi.hoisted(() => ({
  save: vi.fn(), writeFile: vi.fn(), listen: vi.fn(), invoke: vi.fn(),
}));
vi.mock('@tauri-apps/plugin-dialog', () => ({ save: mocks.save }));
vi.mock('@tauri-apps/plugin-fs', () => ({ writeFile: mocks.writeFile }));
vi.mock('@tauri-apps/api/event', () => ({ listen: mocks.listen }));
vi.mock('@tauri-apps/api/core', () => ({
  isTauri: () => Boolean(Reflect.get(globalThis, 'isTauri')), invoke: mocks.invoke,
}));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

it('adds Android view and share filters once while preserving the launcher', () => {
  const dir = mkdtempSync(join(tmpdir(), 'vajrapix-intents-'));
  const file = join(dir, 'AndroidManifest.xml');
  try {
    writeFileSync(file, '<activity android:name=".MainActivity"><intent-filter>MAIN</intent-filter></activity>');
    const inject = () => execFileSync(process.execPath, ['scripts/android-intents.mjs', file]);
    inject();
    const xml = readFileSync(file, 'utf8');
    inject();
    expect(readFileSync(file, 'utf8')).toBe(xml);
    expect(xml).toContain('<intent-filter>MAIN</intent-filter>');
    for (const action of ['VIEW', 'SEND', 'SEND_MULTIPLE']) {
      expect(xml).toContain('android.intent.action.' + action + '"');
    }
    expect(xml.match(/image\/\*/g)).toHaveLength(3);
  } finally {
    rmSync(file, { force: true });
    rmSync(dir, { recursive: true });
  }
});

it('downloads immediately on the web and revokes the URL', async () => {
  const anchor = { click: vi.fn(), remove: vi.fn(), href: '', download: '' };
  vi.stubGlobal('document', { createElement: () => anchor, body: { appendChild: vi.fn() } });
  vi.stubGlobal('window', { setTimeout: (cb: () => void) => cb() });
  const revoke = vi.spyOn(URL, 'revokeObjectURL');
  expect(await saveFile(new Blob(['abc']), 'a.png')).toBe(true);
  expect(anchor.download).toBe('a.png');
  expect(anchor.click).toHaveBeenCalledOnce();
  expect(revoke).toHaveBeenCalledWith(anchor.href);
  expect(mocks.save).not.toHaveBeenCalled();
});

it('writes only the selected destination and respects cancellation', async () => {
  vi.stubGlobal('isTauri', true);
  mocks.save.mockResolvedValueOnce(null).mockResolvedValueOnce('selected.vj');
  const data = new Blob([new Uint8Array([0, 255])]);
  expect(await saveFile(data, 'file.vj')).toBe(false);
  expect(mocks.writeFile).not.toHaveBeenCalled();
  expect(await saveFile(data, 'file.vj')).toBe(true);
  expect(mocks.writeFile).toHaveBeenCalledWith('selected.vj', new Uint8Array([0, 255]));
});

it('drains queued files and receives later Android shares', async () => {
  const receive = vi.fn().mockResolvedValue(undefined);
  const failed = vi.fn();
  mocks.invoke.mockResolvedValueOnce(['a.vj']).mockResolvedValueOnce(new TextEncoder().encode('VJIM').buffer)
    .mockResolvedValueOnce(['', '']).mockResolvedValueOnce(new Uint8Array([255]).buffer)
    .mockResolvedValueOnce([137]);
  await watchLaunches(receive, failed);
  await vi.waitFor(() => expect(receive).toHaveBeenCalledOnce());
  expect(receive.mock.calls[0]![0][0].name).toBe('a.vj');
  mocks.listen.mock.calls[0]![1]();
  await vi.waitFor(() => expect(receive).toHaveBeenCalledTimes(2));
  expect(receive.mock.calls[1]![0].map((file: File) => file.type)).toEqual(['image/jpeg', 'image/png']);
  expect(failed).not.toHaveBeenCalled();
});

it('shows downloads on web and skips downloads and PWA registration in Tauri', () => {
  expect(renderToStaticMarkup(createElement(Downloads))).toContain('Get the app');
  vi.stubGlobal('isTauri', true);
  expect(renderToStaticMarkup(createElement(Downloads))).toBe('');
  const register = vi.fn();
  vi.stubGlobal('navigator', { serviceWorker: {} });
  startUpdates(register);
  expect(register).not.toHaveBeenCalled();
});

it.each([
  ['Linux; Android 15', 'Android'], ['X11 Linux', 'Linux'], ['Windows NT', 'Windows'],
  ['Macintosh; Intel Mac OS X', 'macOS'], ['iPhone like Mac OS X', undefined], ['', undefined],
])('recommends an installer for %s only when supported', (agent, expected) => {
  expect(detectOS(agent)).toBe(expected);
  const list = downloads(agent);
  expect(list).toHaveLength(4);
  const available = expected === 'Windows' || expected === 'Android';
  expect(list.find(item => item.recommended)?.platform).toBe(available ? expected : undefined);
  if (available) expect(list[0]?.platform).toBe(expected);
});

const releasePage = 'https://github.com/ganesh1729-bit/vajrapix/releases/latest';
const assets = [
  'Vajrapix-5.0.0-windows-x64.exe',
  'Vajrapix-5.0.0-windows-x64.msi',
  'Vajrapix-5.0.0-android-debug-signed.apk',
  'SHA256SUMS.txt',
].map(name => releasePage + '/download/' + name);

it('links directly to the published installers and checksums without build flags', () => {
  const urls = downloads('').flatMap(item => item.assets.map(asset => asset.url));
  expect([...urls, checksums]).toEqual(assets);
  expect(latest).toBe(releasePage);
});

it('opens only the GitHub release page in a new tab', () => {
  vi.stubGlobal('navigator', { userAgent: 'Android' });
  const html = renderToStaticMarkup(createElement(DownloadModal, { close: vi.fn() }));
  const links = html.match(/<a\b[^>]*>/g) ?? [];
  expect(links).toHaveLength(5);
  for (const url of assets) {
    const link = links.find(tag => tag.includes('href="' + url + '"'));
    expect(link).toContain(' download');
    expect(link).not.toContain('target=');
  }
  const release = links.find(tag => tag.includes('href="' + releasePage + '"'));
  expect(release).toContain('target="_blank"');
  expect(release).toContain('rel="noopener noreferrer"');
  expect(html).toContain('View release on GitHub');
});
