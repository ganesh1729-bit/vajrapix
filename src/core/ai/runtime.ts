import { env, LogLevel, ModelRegistry, pipeline, PretrainedConfig, RawImage } from '@huggingface/transformers';
import type { DataType } from '@huggingface/transformers';
import type { RawPixelBuffer } from '../../types/image';
import type {
  AiBackend, AiModelPreferences, AiTaskId, ModelCacheEntry, ModelDownloadProgress, ModelPreset,
} from '../../types/v3';
import { resolveActiveModel, validateCustomModelId } from './modelRegistry';
import { modelFetch } from './modelNetwork';
export { modelFetch, workerPolicy } from './modelNetwork';

export type ImageInput = ArrayBuffer | RawPixelBuffer;
export type Progress = (event: ModelDownloadProgress) => void;
export interface ModelOptions {
  preferences?: AiModelPreferences;
  backend?: AiBackend;
}

export function wasmThreads(device: { userAgent?: string; deviceMemory?: number; hardwareConcurrency?: number }, isolated: boolean) {
  if (!isolated || (device.deviceMemory ?? Infinity) <= 4) return 1;
  const mobile = /Android|Mobile|iPhone|iPad|iPod/i.test(device.userAgent ?? '');
  return Math.max(1, Math.min(mobile ? 2 : 4, Math.ceil((device.hardwareConcurrency ?? 2) / 2)));
}

const wasm = env.backends?.onnx?.wasm;
if (wasm) wasm.numThreads = wasmThreads(globalThis.navigator ?? {}, globalThis.crossOriginIsolated);

env.allowLocalModels = false;
env.useBrowserCache = true;
env.useWasmCache = false; // The local service worker caches versioned assets.
env.logLevel = LogLevel.WARNING;
env.fetch = modelFetch;

export async function getCapabilities() {
  try {
    type Adapter = {
      features: { has(key: string): boolean };
      limits: { maxBufferSize: number; maxStorageBufferBindingSize: number };
    };
    type Gpu = { requestAdapter(): Promise<Adapter | null> };
    const navigator = globalThis.navigator as Navigator & { gpu?: Gpu };
    const adapter = await navigator?.gpu?.requestAdapter();
    const shaderF16 = adapter?.features.has('shader-f16') ?? false;
    const limits = adapter?.limits;
    const usable = limits && limits.maxStorageBufferBindingSize >= 128 * 1024 ** 2
      && limits.maxBufferSize >= 256 * 1024 ** 2;
    return { webgpu: !!adapter, shaderF16, backend: usable && shaderF16 ? 'webgpu' as const : 'wasm' as const };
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
  if (backend === 'wasm' && custom && /fp?16$/.test(model.dtype)) model.dtype = 'fp32';
  if (backend === 'webgpu' && wasmFallbacks.has(task + ':' + model.modelId)) {
    return resolveModel(task, { ...options, backend: 'wasm' });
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
  if (wasm && !wasm.wasmBinary) {
    const { localRuntime } = await import('./localRuntime');
    const { factory, binary } = await localRuntime();
    wasm.wasmPaths = { mjs: factory };
    wasm.wasmBinary = binary;
  }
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

// ai.worker serializes loads, runs and cache operations. Keep only one resident model.
let active: { key: string; pipe: Awaited<ReturnType<typeof load>> } | undefined;
const tasks = { 'ai-detect': 'image-classification', depth: 'depth-estimation', 'pii-vision': 'object-detection' } as const;
type Pipe<T extends keyof typeof tasks> = Awaited<ReturnType<typeof pipeline<typeof tasks[T]>>>;

async function release(task?: AiTaskId) {
  if (!active || (task && !active.key.startsWith(task + ':'))) return;
  const { pipe } = active;
  active = undefined;
  await pipe.dispose();
}

const corrupt = /protobuf|pars(?:e|ing)|deserializ|invalid wire|invalid model|unexpected end|truncated/i;

async function loadChecked(model: ModelPreset, backend: AiBackend, emit?: Progress) {
  try {
    return await load(model, backend, emit);
  } catch (error) {
    if (!corrupt.test(String(error)) || !globalThis.caches) throw error;
    const cache = await caches.open(env.cacheKey);
    const prefix = repoPrefix(model.modelId) + 'main/';
    // Preserve other working precisions, particularly an offline CPU fallback.
    const file = model.dtype === 'fp32' ? 'model.onnx' : model.dtype === 'q8' ? 'model_quantized.onnx'
      : 'model_' + model.dtype + '.onnx';
    const purge = async () => {
      const keys = (await cache.keys()).filter(k => k.url.startsWith(prefix) &&
        (model.id.startsWith('custom:') ? /\.onnx/.test(k.url) : k.url.startsWith(prefix + 'onnx/' + file)));
      for (const key of keys) {
        if (!await cache.delete(key)) throw new Error('Could not remove corrupted model.');
      }
      return keys.length;
    };
    if (!await purge()) throw error;
    try {
      return await load(model, backend, emit);
    } catch (retry) {
      if (corrupt.test(String(retry))) await purge();
      throw retry;
    }
  }
}

function reason(error: unknown) {
  return (error instanceof Error ? error.message : String(error))
    .replace(/https?:\/\/\S+/g, '[URL]').replace(/\s+/g, ' ').slice(0, 140);
}

export async function withPipeline<T extends keyof typeof tasks, R>(
  task: T, options: ModelOptions, emit: Progress | undefined,
  run: (context: { pipe: Pipe<T>; modelId: string; backend: AiBackend }) => Promise<R>,
): Promise<R> {
  const selected = await resolveModel(task, options);
  const { modelId } = selected.model;
  async function attempt({ model, backend }: typeof selected) {
    if (model.pipelineTask !== tasks[task]) throw new Error('Incompatible model task.');
    const key = [task, modelId, model.dtype, backend].join(':');
    emit?.({ task, modelId, status: 'loading', progress: 0, totalBytes: model.approxSizeMb * 1e6 || undefined });
    if (active?.key !== key) {
      await release();
      active = { key, pipe: await loadChecked(model, backend, emit) };
    }
    emit?.({ task, modelId, status: 'ready', progress: 100 });
    return run({ pipe: active.pipe as Pipe<T>, modelId, backend });
  }
  try {
    return await attempt(selected);
  } catch (error) {
    await release().catch(() => undefined);
    if (selected.backend === 'wasm') throw new Error('WASM · ' + reason(error));
    wasmFallbacks.add(task + ':' + modelId);
    try {
      return await attempt(await resolveModel(task, { ...options, backend: 'wasm' }));
    } catch (retry) {
      await release().catch(() => undefined);
      throw new Error('WebGPU → WASM · ' + reason(error) + ' → ' + reason(retry));
    }
  }
}

export function getPipeline(task: 'pii-vision', options: ModelOptions, emit?: Progress) {
  return withPipeline(task, options, emit, async context => context);
}

export async function disposeAllPipelines() {
  wasmFallbacks.clear();
  await release();
}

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
  if (model.pipelineTask !== 'ocr') {
    const cache = await caches.open(env.cacheKey);
    const keys = (await cache.keys()).filter(k => k.url.startsWith(repoPrefix(modelId)) && k.url.includes('.onnx'));
    let bytes = 0;
    for (const key of keys) {
      const entry = await cache.match(key.url);
      bytes += Number(entry?.headers.get('content-length')) || 0;
      await entry?.body?.cancel();
    }
    if (keys.length) return { task, presetId: id, modelId, approxSizeMb: bytes ? Math.ceil(bytes / 1e6) : approxSizeMb,
      backend, cached, hasWeights: true };
  }
  return { task, presetId: id, modelId, approxSizeMb, backend, cached };
}

export async function clearModelCache(task: AiTaskId, options: ModelOptions = {}) {
  const { model } = await resolveModel(task, options);
  await release(task);
  if (model.pipelineTask === 'ocr') return (await import('idb-keyval')).del(englishKey);
  // Never discover files remotely to delete them. Include partial downloads
  // and both GPU and CPU precisions, without touching similarly named repos.
  const cache = await caches.open(env.cacheKey);
  const prefix = repoPrefix(model.modelId);
  for (const key of await cache.keys()) {
    const retired = model.id === 'community-forensics' && key.url.startsWith(repoPrefix('onnx-community/CommunityForensics-DeepfakeDet-ViT-ONNX'));
    if ((retired || key.url.startsWith(prefix)) && !await cache.delete(key)) throw new Error('Could not remove cached model.');
  }
}
