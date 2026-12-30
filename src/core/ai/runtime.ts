import { env, LogLevel, ModelRegistry, pipeline, PretrainedConfig, RawImage } from '@huggingface/transformers';
import type { DataType } from '@huggingface/transformers';
import type { RawPixelBuffer } from '../../types/image';
import type {
  AiBackend, AiModelPreferences, AiTaskId, ModelCacheEntry, ModelDownloadProgress, ModelPreset,
} from '../../types/v3';
import { resolveActiveModel, validateCustomModelId } from './modelRegistry';

export type ImageInput = ArrayBuffer | RawPixelBuffer;
export type Progress = (event: ModelDownloadProgress) => void;
export interface ModelOptions {
  preferences?: AiModelPreferences;
  backend?: AiBackend;
}

export const workerPolicy = "script-src 'self' 'wasm-unsafe-eval' blob: https://cdn.jsdelivr.net/npm/; worker-src 'self' blob:; connect-src 'self' https://huggingface.co https://cdn-lfs.huggingface.co https://*.hf.co https://cdn.jsdelivr.net/npm/";

function isOrtRuntime(url: URL) {
  return url.origin === 'https://cdn.jsdelivr.net' && !url.search
    && /^\/npm\/onnxruntime-web@[\w.-]+\/dist\/ort-wasm-[\w.-]+\.(?:mjs|wasm)$/.test(url.pathname);
}

function trusted(url: URL) {
  return url.protocol === 'https:' && !url.port && (url.hostname === 'huggingface.co'
    || url.hostname === 'cdn-lfs.huggingface.co' || url.hostname.endsWith('.hf.co') || isOrtRuntime(url));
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
  const response = await fetch(request.url, {
    method: request.method, headers, signal: request.signal, cache: request.cache,
    credentials: 'omit', referrerPolicy: 'no-referrer',
    redirect: !isOrtRuntime(url) && await redirectsProtected() ? 'follow' : 'error',
  });
  if (response.url && !trusted(new URL(response.url))) throw new Error('Blocked model redirect.');
  return response;
}

env.allowLocalModels = false;
env.useBrowserCache = true;
// Keep Transformers.js's version-matched jsDelivr URLs. It loads and caches
// the runtime when the first ONNX session is created.
env.logLevel = LogLevel.WARNING;
env.fetch = modelFetch;

export async function getCapabilities() {
  try {
    type Gpu = { requestAdapter(): Promise<{ features: { has(key: string): boolean } } | null> };
    const navigator = globalThis.navigator as Navigator & { gpu?: Gpu };
    const adapter = await navigator?.gpu?.requestAdapter();
    const shaderF16 = adapter?.features.has('shader-f16') ?? false;
    return { webgpu: !!adapter, shaderF16, backend: shaderF16 ? 'webgpu' as const : 'wasm' as const };
  } catch {
    return { webgpu: false, shaderF16: false, backend: 'wasm' as const };
  }
}

const wasmFallbacks = new Set<string>();

export async function resolveModel(task: AiTaskId, options: ModelOptions = {}) {
  const prefs = options.preferences;
  const custom = prefs?.customOverrides[task];
  if (custom && (custom.task !== task || !validateCustomModelId(custom.modelId) || task === 'pii-ocr')) {
    throw new Error('Use a valid owner/model ID for a supported ONNX task.');
  }
  const backend = task === 'pii-ocr' || options.backend === 'wasm'
    ? 'wasm' : (await getCapabilities()).backend;
  const model = resolveActiveModel(task, prefs?.selectedPresetIds[task], custom, backend);
  if (!/^(auto|fp32|fp16|q8|int8|uint8|q4|bnb4|q4f16|q2|q2f16|q1|q1f16)$/.test(model.dtype)) {
    throw new Error('Unsupported model precision.');
  }
  if (backend === 'webgpu' && wasmFallbacks.has(task + ':' + model.modelId)) {
    return { model: resolveActiveModel(task, prefs?.selectedPresetIds[task], custom, 'wasm'), backend: 'wasm' as const };
  }
  return { model, backend };
}

export async function toRawImage(input: ImageInput) {
  if (input instanceof ArrayBuffer) return RawImage.fromBlob(new Blob([input]));
  const { width, height, data } = input;
  if (![width, height].every(n => Number.isSafeInteger(n) && n > 0)
    || !(data instanceof Uint8ClampedArray) || data.length !== width * height * 4) {
    throw new Error('Expected a complete RGBA image.');
  }
  return new RawImage(data, width, height, 4);
}

function settings(model: ModelPreset, backend: AiBackend) {
  return { dtype: model.dtype as DataType, device: backend };
}

async function load(model: ModelPreset, backend: AiBackend, emit?: Progress) {
  const { task, modelId, pipelineTask } = model;
  if (pipelineTask === 'ocr') throw new Error('Use Tesseract for OCR.');
  return pipeline(pipelineTask, modelId, {
    ...settings(model, backend),
    progress_callback(event) {
      if (event.status === 'progress_total') {
        emit?.({ task, modelId, status: 'downloading', progress: event.progress,
          loadedBytes: event.loaded, totalBytes: event.total });
      }
    },
  });
}

const active = new Map<string, ReturnType<typeof load>>();

const tasks = { 'ai-detect': 'image-classification', depth: 'depth-estimation', 'pii-vision': 'object-detection' } as const;
type Pipe<T extends keyof typeof tasks> = Awaited<ReturnType<typeof pipeline<typeof tasks[T]>>>;

export async function getPipeline<T extends keyof typeof tasks>(task: T, options: ModelOptions, emit?: Progress):
Promise<{ pipe: Pipe<T>; modelId: string; backend: AiBackend }> {
  const { model, backend } = await resolveModel(task, options);
  if (model.pipelineTask !== tasks[task]) throw new Error('Incompatible model task.');
  const { modelId, dtype } = model;
  const key = [task, modelId, dtype, backend].join(':');
  emit?.({ task, modelId, status: 'loading', progress: 0, totalBytes: model.approxSizeMb * 1e6 || undefined });
  let pending = active.get(key);
  if (!pending) {
    pending = load(model, backend, emit);
    active.set(key, pending);
  }
  try {
    const pipe = await pending;
    emit?.({ task, modelId, status: 'ready', progress: 100 });
    return { pipe: pipe as Pipe<T>, modelId, backend };
  } catch (error) {
    if (active.get(key) === pending) active.delete(key);
    if (backend === 'webgpu' && /gpu|shader|adapter|device|execution provider|out of memory|backend|f16/i.test(String(error))) {
      // Re-resolve dtype as well as device. A WASM failure cannot recurse.
      const fallback = await getPipeline(task, { ...options, backend: 'wasm' }, emit);
      wasmFallbacks.add(task + ':' + modelId);
      return fallback;
    }
    emit?.({ task, modelId, status: 'error', progress: 0, message: 'Check model compatibility and connectivity.' });
    throw error;
  }
}

export async function disposePipeline(task?: AiTaskId) {
  for (const key of wasmFallbacks) if (!task || key.startsWith(task + ':')) wasmFallbacks.delete(key);
  await Promise.all([...active].map(async ([key, pending]) => {
    if (task && !key.startsWith(task + ':')) return;
    active.delete(key);
    const pipe = await pending.catch(() => null);
    await pipe?.dispose();
  }));
}

export const disposeAllPipelines = () => disposePipeline();

// Tesseract v7 stores language files in idb-keyval under cachePath/language.traineddata.
export const ocrCachePath = 'vajrapix-v3';
const englishKey = ocrCachePath + '/eng.traineddata';

// Cache keys retain the original Hub URL even after a signed CDN redirect.
const repoPrefix = (id: string) => 'https://huggingface.co/' + id + '/resolve/';

async function cachedPipeline(model: ModelPreset, backend: AiBackend) {
  if (model.pipelineTask === 'ocr') return !!await (await import('idb-keyval')).get(englishKey);
  const cache = await caches.open(env.cacheKey);
  // Registry discovery treats a missing processor as optional. All our vision
  // tasks require one, including after an interrupted first download.
  const prefix = repoPrefix(model.modelId) + 'main/';
  const urls = new Set((await cache.keys()).map(key => key.url));
  if (!urls.has(prefix + 'preprocessor_config.json')) return false;
  const response = await cache.match(prefix + 'config.json');
  if (!response) return false;
  const raw: unknown = await response.json().catch(() => null);
  if (!raw || typeof raw !== 'object') return false;
  const files = await ModelRegistry.get_model_files(model.modelId, {
    ...settings(model, backend), config: new PretrainedConfig(raw), local_files_only: true,
  });
  return files.every(file => urls.has(prefix + file));
}

export async function getCacheStatus(task: AiTaskId, options: ModelOptions = {}): Promise<ModelCacheEntry> {
  const { model, backend } = await resolveModel(task, options);
  const { id, modelId, approxSizeMb } = model;
  const cached = await cachedPipeline(model, backend);
  return { task, presetId: id, modelId, approxSizeMb, backend, cached };
}

export async function clearModelCache(task: AiTaskId, options: ModelOptions = {}) {
  const { model } = await resolveModel(task, options);
  await disposePipeline(task);
  if (model.pipelineTask === 'ocr') return (await import('idb-keyval')).del(englishKey);
  // Never discover files remotely to delete them. Include partial downloads
  // and both GPU and CPU precisions, without touching similarly named repos.
  const cache = await caches.open(env.cacheKey);
  const prefix = repoPrefix(model.modelId);
  for (const key of await cache.keys()) {
    if (key.url.startsWith(prefix) && !await cache.delete(key)) throw new Error('Could not remove cached model.');
  }
}
