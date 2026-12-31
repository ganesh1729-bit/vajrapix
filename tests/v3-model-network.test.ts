import { readFileSync } from 'node:fs';
import { afterEach, expect, it, vi } from 'vitest';
import { clearModelCache, getCacheStatus, modelFetch, workerPolicy } from '../src/core/ai/runtime';
import { headers } from '../vercel.json';

const repo = 'https://huggingface.co/onnx-community/depth-anything-v2-small';
const prefix = repo + '/resolve/main/';
const wasm = { backend: 'wasm' as const };

afterEach(() => { vi.unstubAllGlobals(); });

function offlineCache() {
  const fetch = vi.fn().mockRejectedValue(new Error('Network unavailable'));
  const files = new Map<string, string>();
  vi.stubGlobal('fetch', fetch);
  vi.stubGlobal('caches', { open: async () => ({
    keys: async () => [...files.keys()].map(url => new Request(url)),
    match: async (url: string) => files.has(url) ? new Response(files.get(url)) : undefined,
    delete: async (key: Request) => files.delete(key.url),
  }) });
  return { files, fetch };
}

it('checks partial and complete caches without remote file discovery', async () => {
  const { files, fetch } = offlineCache();
  const cached = async () => (await getCacheStatus('depth', wasm)).cached;
  files.set(prefix + 'config.json', '{"model_type":"depth_anything"}');
  expect(await cached()).toBe(false);
  files.set(prefix + 'preprocessor_config.json', '{}');
  expect(await cached()).toBe(false);
  files.set(prefix + 'onnx/model_quantized.onnx', 'weights');
  expect(await cached()).toBe(true);
  expect(fetch).not.toHaveBeenCalled();
});

it('clears empty and partial repositories offline, including other precisions', async () => {
  const { files, fetch } = offlineCache();
  await clearModelCache('depth', wasm);
  const unrelated = repo + '-other/resolve/main/config.json';
  files.set(unrelated, '{}');
  files.set(prefix + 'config.json', '{}');
  files.set(prefix + 'onnx/model_fp16.onnx', 'weights');
  await clearModelCache('depth', wasm);
  expect([...files.keys()]).toEqual([unrelated]);
  expect(fetch).not.toHaveBeenCalled();
});

it('keeps the page offline and deploys the exact worker redirect allowlist', () => {
  const page = readFileSync('index.html', 'utf8');
  expect(page).toContain("connect-src 'none';");
  expect(page).not.toContain('cdn.jsdelivr.net');
  expect(readFileSync('public/_headers', 'utf8')).toContain('Content-Security-Policy: ' + workerPolicy);
  expect(headers[0]?.headers[0]?.value).toBe(workerPolicy);
  expect(workerPolicy.split('; ')).toEqual([
    "script-src 'self' 'wasm-unsafe-eval' blob: https://cdn.jsdelivr.net/npm/",
    "worker-src 'self' blob:",
    "connect-src 'self' https://huggingface.co https://cdn-lfs.huggingface.co https://*.hf.co https://cdn.jsdelivr.net/npm/",
  ]);
});

it('allows versioned ORT runtime files from jsDelivr without following redirects', async () => {
  const fetch = vi.fn().mockResolvedValue(new Response());
  vi.stubGlobal('fetch', fetch);
  const cdn = 'https://cdn.jsdelivr.net/npm/';
  for (const extension of ['wasm', 'mjs']) {
    const url = cdn + 'onnxruntime-web@1.31.1/dist/ort-wasm-simd-threaded.asyncify.' + extension;
    await modelFetch(url);
    expect(fetch).toHaveBeenLastCalledWith(url, expect.objectContaining({
      method: 'GET', redirect: 'error', credentials: 'omit', referrerPolicy: 'no-referrer',
    }));
    await expect(modelFetch(url + '?data=example')).rejects.toThrow(/unsafe/);
    await expect(modelFetch(url, { method: 'POST', body: 'example' })).rejects.toThrow(/unsafe/);
  }
  await expect(modelFetch(cdn + 'other-package@1.0.0/dist/ort-wasm-test.wasm')).rejects.toThrow(/unsafe/);
  expect(fetch).toHaveBeenCalledTimes(2);
});

it('refuses redirects without worker CSP, and rejects a disallowed response URL', async () => {
  const fetch = vi.fn().mockResolvedValue({ url: 'https://example.invalid/weights' });
  vi.stubGlobal('fetch', fetch);
  await expect(modelFetch(prefix + 'weights')).rejects.toThrow(/redirect/);
  expect(fetch).toHaveBeenCalledWith(prefix + 'weights', expect.objectContaining({ redirect: 'error' }));
  await expect(modelFetch('https://bad.hf.co.example.org/weights')).rejects.toThrow();
  expect(fetch).toHaveBeenCalledOnce();
});

it('permits browser-followed signed HF redirects under the worker CSP', async () => {
  const url = prefix + 'onnx/model.onnx';
  const worker = 'https://localhost/assets/ai.worker-123.js';
  vi.stubGlobal('location', { href: worker });
  const fetch = vi.fn().mockResolvedValueOnce(new Response(null, {
    headers: { 'Content-Security-Policy': workerPolicy },
  }));
  vi.stubGlobal('fetch', fetch);
  for (const host of ['cdn-lfs-us-1.hf.co', 'cas-bridge.xethub.hf.co']) {
    const signed = 'https://' + host + '/file?signature=example';
    fetch.mockResolvedValueOnce(Object.defineProperty(new Response(new Uint8Array([8, 1]), {
      headers: { 'Content-Length': '2' },
    }), 'url', { value: signed }));
    expect((await (await modelFetch(url)).arrayBuffer()).byteLength).toBe(2);
    expect(fetch).toHaveBeenLastCalledWith(url, expect.objectContaining({
      redirect: 'follow', credentials: 'omit', referrerPolicy: 'no-referrer',
    }));
  }
});

it.each([[206, '2', 'ab'], [200, '4', 'ab'], [200, '0', ''], [200, '6', '<html>']] as const)(
  'rejects invalid ONNX downloads (%i, length %s, body %s)', async (status, length, body) => {
    vi.stubGlobal('fetch', async () => new Response(body, { status, headers: { 'content-length': length } }));
    await expect(modelFetch(prefix + 'onnx/model.onnx').then(r => r.arrayBuffer())).rejects.toThrow(/ONNX/);
  });
