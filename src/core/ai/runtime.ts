import { env, LogLevel, ModelRegistry, pipeline, RawImage } from '@huggingface/transformers';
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

const hosts = new Set([
  'huggingface.co', 'cdn-lfs.huggingface.co', 'cdn-lfs.hf.co',
  'cdn-lfs-us-1.hf.co', 'cdn-lfs-eu-1.hf.co', 'cas-bridge.xethub.hf.co',
]);

export async function modelFetch(input: RequestInfo | URL, init?: RequestInit) {
  const request = new Request(input, init);
  const url = new URL(request.url);
  const runtimeFile = url.hostname === 'cdn.jsdelivr.net'
    && /^\/npm\/onnxruntime-web@[\w.-]+\/dist\/ort-wasm-[\w.-]+\.(wasm|mjs)$/.test(url.pathname);
  if (url.protocol !== 'https:' || url.port || (!hosts.has(url.hostname) && !runtimeFile)
    || !['GET', 'HEAD'].includes(request.method) || request.body || init?.body != null
    || (input instanceof Request && (input.body || !['GET', 'HEAD'].includes(input.method)))) {
    throw new Error('Blocked unsafe model request.');
  }
  return fetch(request, { credentials: 'omit', referrerPolicy: 'no-referrer' });
}

env.allowLocalModels = false;
env.useBrowserCache = true;
env.useWasmCache = true;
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

export async function getPipeline<T extends keyof typeof tasks>(task: T, options: ModelOptions, emit?: Progress) {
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
    emit?.({ task, modelId, status: 'error', progress: 0, message: 'Check model compatibility and connectivity.' });
    throw error;
  }
}

export async function disposePipeline(task?: AiTaskId) {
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

export async function getCacheStatus(task: AiTaskId, options: ModelOptions = {}): Promise<ModelCacheEntry> {
  const { model, backend } = await resolveModel(task, options);
  const { id, modelId, approxSizeMb, pipelineTask } = model;
  const cached = pipelineTask === 'ocr'
    ? !!await (await import('idb-keyval')).get(englishKey)
    : await ModelRegistry.is_pipeline_cached(pipelineTask, modelId, settings(model, backend));
  return { task, presetId: id, modelId, approxSizeMb, backend, cached };
}

export async function clearModelCache(task: AiTaskId, options: ModelOptions = {}) {
  const { model, backend } = await resolveModel(task, options);
  await disposePipeline(task);
  if (model.pipelineTask === 'ocr') return (await import('idb-keyval')).del(englishKey);
  const result = await ModelRegistry.clear_pipeline_cache(
    model.pipelineTask, model.modelId, settings(model, backend),
  );
  if (result.filesDeleted < result.filesCached) throw new Error('Some cached model files could not be removed.');
}
