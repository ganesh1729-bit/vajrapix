import { checkedWeights } from './modelDownload';

export const workerPolicy = "script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:; connect-src 'self' https://huggingface.co https://cdn-lfs.huggingface.co https://*.hf.co";

function trusted(url: URL) {
  return url.protocol === 'https:' && !url.port && (url.hostname === 'huggingface.co'
    || url.hostname === 'cdn-lfs.huggingface.co' || url.hostname.endsWith('.hf.co'));
}

// Worker scripts have their own CSP. Only allow automatic redirects when the
// host serves that policy. Manual cross-origin redirects hide Location.
let policyCheck: Promise<boolean> | undefined;
function redirectsProtected() {
  if (!globalThis.location) return false;
  return policyCheck ??= fetch(location.href, {
    method: 'HEAD', redirect: 'error', credentials: 'omit', referrerPolicy: 'no-referrer',
  }).then(r => r.ok && r.headers.get('Content-Security-Policy') === workerPolicy, () => false);
}

export async function modelFetch(input: RequestInfo | URL, init?: RequestInit) {
  const request = new Request(input, init);
  const url = new URL(request.url);
  if (!trusted(url)
    || !['GET', 'HEAD'].includes(request.method) || request.body || init?.body != null
    || (input instanceof Request && (input.body || !['GET', 'HEAD'].includes(input.method)))) {
    throw new Error('Blocked unsafe model request.');
  }
  const headers = new Headers();
  const range = request.headers.get('Range');
  if (range && /^bytes=\d+-\d*$/.test(range)) headers.set('Range', range);
  const weights = request.method === 'GET' && /\.onnx(?:_data(?:_\d+)?)?$/i.test(url.pathname);
  const response = await fetch(request.url, {
    // Cache Storage owns the verified copy. A repair must bypass the HTTP cache.
    method: request.method, headers, signal: request.signal, cache: weights ? 'no-store' : request.cache,
    credentials: 'omit', referrerPolicy: 'no-referrer',
    redirect: await redirectsProtected() ? 'follow' : 'error',
  });
  if (response.url && !trusted(new URL(response.url))) throw new Error('Blocked model redirect.');
  // Transformers probes file size with a one-byte range before the full GET.
  // Only that explicit probe may receive partial content, never a model load.
  if (weights && range === 'bytes=0-0' && response.status === 206 &&
      response.headers.get('content-length') === '1') return response;
  return weights ? checkedWeights(response) : response;
}
