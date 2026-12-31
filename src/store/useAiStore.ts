import { customEngine } from '../workers/customClient';
import type { CustomOptions, ImportSource, SavedModel } from '../core/ai/customSpec';
import { create } from 'zustand';
import { aiEngine } from '../workers/aiWorkerClient';
import { imageEngine } from '../workers/workerClient';
import { useWorkspaceStore } from './useWorkspaceStore';
import {
  MODEL_PRESETS, loadAiModelPreferences, saveAiModelPreferences, resolveActiveModel, validateCustomModelId,
} from '../core/ai/modelRegistry';
import type {
  AiModelPreferences, AiTaskId, ModelPreset, ModelCacheEntry, ModelDownloadProgress,
  AiDetectionResult, AiDepthResult, PiiScanResult,
} from '../types/v3';

export { MODEL_PRESETS, validateCustomModelId };
export function chosen(prefs: AiModelPreferences, task: AiTaskId) {
  return resolveActiveModel(task, prefs.selectedPresetIds[task], prefs.customOverrides[task]);
}
export function selectModel(prefs: AiModelPreferences, model: ModelPreset): AiModelPreferences {
  const { task, id, modelId } = model;
  const customOverrides = { ...prefs.customOverrides };
  const selectedPresetIds = { ...prefs.selectedPresetIds };
  if (id.startsWith('custom:')) {
    if (task === 'pii-ocr' || !validateCustomModelId(modelId)) throw new Error('Invalid custom model.');
    customOverrides[task] = { task, modelId, dtype: model.dtype };
  } else {
    delete customOverrides[task];
    selectedPresetIds[task] = id;
  }
  return { customOverrides, selectedPresetIds };
}
export const customModel = (task: AiTaskId, modelId: string) =>
  resolveActiveModel(task, undefined, { task, modelId });
export const cacheKey = (m: ModelPreset) => m.task + ':' + m.id;
const catalogKey = 'vajrapix.v3.ai.customCatalog';
function catalog(prefs: AiModelPreferences) {
  const models = [...MODEL_PRESETS];
  const add = (task: AiTaskId, id: string) => {
    if (task !== 'pii-ocr' && MODEL_PRESETS.some(m => m.task === task) && validateCustomModelId(id)
      && !models.some(m => m.task === task && m.id === 'custom:' + id)) models.push(customModel(task, id));
  };
  try {
    for (const { task, modelId } of JSON.parse(localStorage.getItem(catalogKey) ?? '[]')) add(task, modelId);
  } catch { /* Private storage may be unavailable. */ }
  for (const item of Object.values(prefs.customOverrides)) add(item.task, item.modelId);
  return models;
}
type Job = 'ai-detect' | 'depth' | 'pii';
interface State {
  inspectorMode: 'Overview' | 'AI Detection' | 'Graph & Map';
  open: boolean;
  aiCapabilities?: Awaited<ReturnType<typeof aiEngine.getCapabilities>>;
  modelPreferences: AiModelPreferences;
  saved: SavedModel[];
  local?: SavedModel;
  saveLocal: (source: ImportSource, options: CustomOptions) => Promise<void>;
  models: readonly ModelPreset[];
  modelCacheStatus: Record<string, ModelCacheEntry>;
  downloadProgress?: ModelDownloadProgress;
  aiDetectionResult?: AiDetectionResult;
  aiDepthResult?: AiDepthResult;
  depthBlob?: Blob;
  piiScanResult?: PiiScanResult;
  busy?: Job | 'maintenance';
  error?: string;
  retry?: { job: Job; task: AiTaskId; scan?: { vision: boolean; ocr: boolean } };
  storageError?: string;
  choose: (model: ModelPreset) => void;
  refresh: () => Promise<void>;
  run: (job: Job, scan?: { vision: boolean; ocr: boolean }, clear?: AiTaskId) => Promise<void>;
  cancel: () => void;
  disposeAll: () => Promise<void>;
  clearModelCache: (model?: ModelPreset | SavedModel) => Promise<void>;
}
const prefs = loadAiModelPreferences();
const empty = { selectedPresetIds: {}, customOverrides: {} };
let generation = 0, refreshId = 0;
const message = (e: unknown) => e instanceof Error ? e.message : 'Local processing failed. Try again.';
export const useAiStore = create<State>((set, get) => {
  async function maintain(operation: () => Promise<void>) {
    if (get().busy) return;
    const token = ++generation;
    set({ busy: 'maintenance', error: undefined, retry: undefined });
    try {
      await operation();
    } catch (e) {
      if (generation === token) set({ error: message(e) });
    } finally {
      if (generation === token) {
        set({ busy: undefined });
        void get().refresh();
      }
    }
  }
  return {
    saved: [],
    saveLocal: (source, options) => maintain(async () => {
      await aiEngine.disposeAll();
      const local = await customEngine.save(source, options);
      set({ local, saved: [...get().saved, local] });
    }),
    inspectorMode: 'Overview', open: false, modelPreferences: prefs, models: catalog(prefs), modelCacheStatus: {},
    choose(model) {
      if (get().busy) return;
      const modelPreferences = selectModel(get().modelPreferences, model);
      const models = [...get().models];
      if (!models.some(m => cacheKey(m) === cacheKey(model))) models.push(model);
      let saved = saveAiModelPreferences(modelPreferences);
      try {
        localStorage.setItem(catalogKey, JSON.stringify(models.filter(m => m.id.startsWith('custom:'))
          .map(({ task, modelId }) => ({ task, modelId }))));
      } catch { saved = false; }
      set({ local: model.task === 'ai-detect' ? undefined : get().local, models, modelPreferences, error: undefined, retry: undefined, storageError: saved ? undefined : 'Preferences apply only to this session.' });
      void get().refresh();
    },
    async refresh() {
      const id = ++refreshId;
      try {
        if (globalThis.indexedDB) {
          const saved = await customEngine.list().catch(() => get().saved);
          if (id !== refreshId) return;
          set({ saved });
        }
        const aiCapabilities = await aiEngine.getCapabilities();
        if (id !== refreshId) return;
        set({ aiCapabilities });
        const statuses: Record<string, ModelCacheEntry> = {};
        let failed = false;
        for (const model of get().models) {
          if (id !== refreshId) return;
          try {
            statuses[cacheKey(model)] = await aiEngine.getCacheStatus(model.task,
              { preferences: selectModel(empty, model) });
          } catch { failed = true; }
        }
        if (id === refreshId) set({ modelCacheStatus: statuses,
          storageError: failed ? 'Some cache details are unavailable.' : get().storageError });
      } catch (e) {
        if (id === refreshId) set({ storageError: message(e) });
      }
    },
    disposeAll: () => maintain(() => aiEngine.disposeAll()),
    clearModelCache: model => maintain(async () => {
      if (!model || 'bytes' in model) {
        const removed = model ? [model] : globalThis.indexedDB ? await customEngine.list() : [];
        if (removed.length) await customEngine.remove(removed);
        if (!model || model.id === get().local?.id) set({ local: undefined });
        if (model) return;
      }
      const results = await Promise.allSettled((model ? [model] : get().models).map(m =>
        aiEngine.clearModelCache(m.task, { preferences: selectModel(empty, m) })));
      if (results.some(r => r.status === 'rejected')) throw new Error('Some models could not be cleared. Retry deletion.');
    }),
    cancel() {
      generation++;
      refreshId++;
      customEngine.cancel();
      aiEngine.cancel();
      set({ busy: undefined, downloadProgress: undefined, error: undefined, retry: undefined });
    },
    async run(job, scan, clear) {
      const { originalBuffer, inspectResult } = useWorkspaceStore.getState();
      if (!originalBuffer || !inspectResult || get().busy || (job === 'pii' && !scan?.ocr && !scan?.vision)) return;
      const token = ++generation;
      const current = () => token === generation && useWorkspaceStore.getState().originalBuffer === originalBuffer;
      const preferences = get().modelPreferences;
      let task: AiTaskId = job === 'pii' ? scan?.vision ? 'pii-vision' : 'pii-ocr' : job;
      const progress = (downloadProgress: ModelDownloadProgress) => {
        if (current() && get().busy === job) {
          task = downloadProgress.task;
          set({ downloadProgress });
        }
      };
      set({ busy: job, error: undefined, retry: undefined, downloadProgress: undefined });
      try {
        const local = job === 'ai-detect' && get().local;
        if (clear && !local) {
          await aiEngine.clearModelCache(clear, { preferences });
          if (!current()) return;
        }
        if (job === 'ai-detect') {
          const detection = { preferences, metadata: inspectResult.metadata, markers: inspectResult.evidence.aiMarkers };
          const aiDetectionResult = local ? await customEngine.run(local.id, originalBuffer, detection)
            : await aiEngine.runAiDetection(originalBuffer, detection, progress);
          if (current()) set({ aiDetectionResult });
        } else if (job === 'depth') {
          const aiDepthResult = await aiEngine.runDepthEstimation(originalBuffer, { preferences }, progress);
          if (!current()) return;
          const { width, height, heatmapRgba } = aiDepthResult;
          const bytes = await imageEngine.encodePixelsToImage({ width, height, data: heatmapRgba }, 'image/png');
          if (current()) set({ aiDepthResult, depthBlob: new Blob([bytes], { type: 'image/png' }) });
        } else {
          const piiScanResult = await aiEngine.runPiiScan(originalBuffer, { preferences, ...scan }, progress);
          if (current()) set({ piiScanResult });
        }
      } catch (e) {
        if (current()) set({ error: message(e).slice(0, 320), retry: { job, task, scan } });
      } finally {
        if (current()) {
          set({ busy: undefined, downloadProgress: undefined });
          void get().refresh();
        }
      }
    },
  };
});

useWorkspaceStore.subscribe((next, prev) => {
  if (next.originalBuffer === prev.originalBuffer && next.previewUrl === prev.previewUrl &&
    next.revision === prev.revision && next.inspectResult === prev.inspectResult) return;
  const state = useAiStore.getState();
  if (state.busy && state.busy !== 'maintenance') state.cancel();
  useAiStore.setState({ aiDetectionResult: undefined, aiDepthResult: undefined, depthBlob: undefined,
    piiScanResult: undefined, error: undefined, retry: undefined });
});
