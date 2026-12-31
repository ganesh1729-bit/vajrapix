import * as Comlink from 'comlink';
import type { AiWorkerApi } from './ai.worker';
import type { DetectionOptions } from '../core/ai/aiImageDetector';
import type { ScanOptions } from '../core/ai/piiDetector';
import type { ImageInput, ModelOptions, Progress } from '../core/ai/runtime';
import type { AiTaskId } from '../types/v3';
import { loadAiModelPreferences } from '../core/ai/modelRegistry';

let generation = 0;
let active: { worker: Worker; api: Comlink.Remote<AiWorkerApi> } | undefined;
const pending = new Set<(reason: Error) => void>();

export function terminateAiWorker(reason: Error = new DOMException('AI processing cancelled.', 'AbortError')) {
  generation++;
  for (const reject of pending) reject(reason);
  pending.clear();
  active?.api[Comlink.releaseProxy]();
  active?.worker.terminate();
  active = undefined;
}

function connect() {
  if (!active) {
    const worker = new Worker(new URL('./ai.worker.ts', import.meta.url), { type: 'module' });
    const fail = () => {
      if (active?.worker === worker) terminateAiWorker(new Error('AI worker failed. Retry with a smaller image.'));
    };
    worker.addEventListener('error', fail);
    worker.addEventListener('messageerror', fail);
    active = { worker, api: Comlink.wrap<AiWorkerApi>(worker) };
  }
  return active.api;
}

function request<T>(invoke: (api: Comlink.Remote<AiWorkerApi>) => Promise<T>) {
  return new Promise<T>((resolve, reject) => {
    const api = connect();
    const work = invoke(api);
    pending.add(reject);
    work.then(resolve, (error: unknown) => {
      if (active?.api === api && error instanceof Error && error.name === 'OcrInitializationError') {
        terminateAiWorker(error);
      } else reject(error);
    }).finally(() => pending.delete(reject));
  });
}

function listener(emit?: Progress) {
  const current = generation;
  return emit && Comlink.proxy<Progress>(event => {
    if (current === generation) emit(event);
  });
}

function selected<T extends ModelOptions>(options: T) {
  return { ...options, preferences: options.preferences ?? loadAiModelPreferences() };
}

// Comlink structured-clones inputs. The workspace keeps ownership of the original buffers.
export const aiEngine = {
  download: (url: string) => request(api => api.download(url)),
  piiBoxesToRedactionStrokes: (...args: Parameters<AiWorkerApi['piiBoxesToRedactionStrokes']>) =>
    request(api => api.piiBoxesToRedactionStrokes(...args)),
  getCapabilities: () => request(api => api.getCapabilities()),
  getCacheStatus: (task: AiTaskId, options: ModelOptions = {}) =>
    request(api => api.getCacheStatus(task, selected(options))),
  clearModelCache: (task: AiTaskId, options: ModelOptions = {}) =>
    request(api => api.clearModelCache(task, selected(options))),
  runAiDetection: (input: ImageInput, options: DetectionOptions = {}, emit?: Progress) =>
    request(api => api.runAiDetection(input, selected(options), listener(emit))),
  runDepthEstimation: (input: ImageInput, options: ModelOptions = {}, emit?: Progress) =>
    request(api => api.runDepthEstimation(input, selected(options), listener(emit))),
  runPiiScan: (input: ImageInput, options: ScanOptions = {}, emit?: Progress) =>
    request(api => api.runPiiScan(input, selected(options), listener(emit))),
  disposeAll: () => active ? request(api => api.disposeAll()) : Promise.resolve(),
  cancel: terminateAiWorker,
};
