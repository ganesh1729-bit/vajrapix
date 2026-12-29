import type { RedactionReport } from '../types/v2';
import { VJ_SIGNATURE, type VaultInspectHeaderResult } from '../types/vault';
import {
  THEME_STORAGE_KEY, readImageDimensionsFromUrl, readInitialTab, readInitialTheme,
  revokeUrl, syncTabQueryParam, syncThemeAttribute,
} from './workspaceBrowser';
import { create } from 'zustand';
import type { ActiveTab, ImageDimensions, RawPixelBuffer } from '../types/image';
import type { InspectResponse } from '../workers/image.worker';
import { imageEngine, terminateImageWorker } from '../workers/workerClient';

export type WorkspaceTab = ActiveTab;
export type ThemeMode = 'light' | 'dark';
export type StageBackdrop = 'dark' | 'paper' | 'checker';

export interface ProcessedMeta {
  label: string;
  filename?: string;
  shareable?: boolean;
  comparable?: boolean;
  width?: number;
  height?: number;
  durationMs?: number;
  mimeType?: string;
  sizeBytes?: number;
}

export interface ToastMessage {
  id: number;
  text: string;
  tone: 'info' | 'success' | 'danger';
}

let toastSeq = 1;
let loadGeneration = 0;
let tabGeneration = 0;

export function workspaceGuard() {
  const tab = tabGeneration;
  const read = readGeneration;
  const load = loadGeneration;
  return () => read === readGeneration && tab === tabGeneration && load === loadGeneration;
}

let readGeneration = 0;
let unlockGeneration = 0;

export function cancelUnlock() {
  ++unlockGeneration;
}

export function beginUnlock() {
  const ticket = ++unlockGeneration;
  return () => ticket === unlockGeneration;
}

export function beginFileLaunch() {
  cancelUnlock();
  const ticket = ++readGeneration;
  return () => ticket === readGeneration;
}

let decoding: Promise<RawPixelBuffer> | undefined;

interface WorkspaceState {
  batchId: number;
  batch: File[];
  setBatch: (files: File[]) => void;
  redaction: RedactionReport | null;
  vault: { bytes: ArrayBuffer; info: VaultInspectHeaderResult } | null;
  decrypted: boolean;
  revision: number;
  file: File | null;
  name: string;
  mimeType: string;
  sizeBytes: number;
  originalBuffer: ArrayBuffer | null;
  previewUrl: string | null;
  dimensions: ImageDimensions | null;

  // Navigation & visual settings
  activeTab: WorkspaceTab;
  theme: ThemeMode;
  stageBackdrop: StageBackdrop;

  // Cached worker outputs
  inspectResult: InspectResponse | null;
  rawPixels: RawPixelBuffer | null;
  processedBlob: Blob | null;
  processedUrl: string | null;
  processedMeta: ProcessedMeta | null;

  // UX feedback
  isLoading: boolean;
  loadingLabel: string;
  error: string | null;
  toast: ToastMessage | null;

  // Actions
  loadImageFile: (file: File) => Promise<void>;
  loadImageBuffer: (buffer: ArrayBuffer, name: string, mimeType: string, decrypted?: boolean, redaction?: RedactionReport) => Promise<void>;
  clearImage: () => void;
  setActiveTab: (tab: WorkspaceTab) => void;
  setTheme: (theme: ThemeMode) => void;
  toggleTheme: () => void;
  setStageBackdrop: (backdrop: StageBackdrop) => void;
  ensureRawPixels: () => Promise<RawPixelBuffer | null>;
  setProcessedOutput: (blob: Blob, meta: ProcessedMeta) => void;
  clearProcessedOutput: () => void;
  setLoading: (isLoading: boolean, label?: string) => void;
  setError: (error: string | null) => void;
  showToast: (text: string, tone?: ToastMessage['tone']) => void;
  dismissToast: () => void;
  resetWorker: () => void;
}

const initialTheme = readInitialTheme();
syncThemeAttribute(initialTheme);

export const useWorkspaceStore = create<WorkspaceState>((set, get) => ({
  batch: [],
  batchId: 0,
  setBatch: files => set(state => ({ batch: files, batchId: state.batchId + 1 })),
  redaction: null, revision: 0, vault: null, decrypted: false,
  file: null,
  name: '',
  mimeType: '',
  sizeBytes: 0,
  originalBuffer: null,
  previewUrl: null,
  dimensions: null,

  activeTab: readInitialTab(),
  theme: initialTheme,
  stageBackdrop: 'dark',

  inspectResult: null,
  rawPixels: null,
  processedBlob: null,
  processedUrl: null,
  processedMeta: null,

  isLoading: false,
  loadingLabel: '',
  error: null,
  toast: null,

  async loadImageFile(file: File): Promise<void> {
    cancelUnlock();
    set({ batch: [] });
    const ticket = ++readGeneration;
    try {
      set({ isLoading: true, loadingLabel: 'Reading file locally…', error: null });
      const buffer = await file.arrayBuffer();
      if (ticket !== readGeneration) return;
      const signature = (data: ArrayBuffer) => data.byteLength >= 4 ? new DataView(data).getUint32(0) : 0;
      const png = signature(buffer) === 0x89504e47;
      const trailer = png ? await imageEngine.extractVjFromPolyglotPng(buffer) : null;
      if (ticket !== readGeneration) return;
      const bytes = trailer && signature(trailer) === VJ_SIGNATURE ? trailer : buffer;
      if (/\.vj(\.png)?$/i.test(file.name) || signature(bytes) === VJ_SIGNATURE) {
        const info = await imageEngine.inspectVjHeader(bytes);
        if (ticket !== readGeneration) return;
        get().clearImage();
        get().setActiveTab('vault');
        set({ vault: { bytes, info }, name: file.name, sizeBytes: file.size, revision: get().revision + 1 });
        return;
      }
      if (ticket !== readGeneration) return;
      const mimeType = file.type || 'image/png';
      const pending = get().loadImageBuffer(buffer, file.name || 'image.png', mimeType);
      set({ file });
      await pending;
    } catch (err) {
      if (ticket !== readGeneration) return;
      set({
        isLoading: false,
        loadingLabel: '',
        error: err instanceof Error ? err.message : 'Failed to read the selected file.',
      });
    }
  },

  async loadImageBuffer(buffer: ArrayBuffer, name: string, mimeType: string, decrypted = false, redaction: RedactionReport | null = null): Promise<void> {
    cancelUnlock();
    ++readGeneration;
    decoding = undefined;
    if (get().originalBuffer) terminateImageWorker();
    const myGen = ++loadGeneration;
    const prev = get();
    revokeUrl(prev.previewUrl);
    revokeUrl(prev.processedUrl);

    const blob = new Blob([buffer], { type: mimeType || 'image/png' });
    const previewUrl = URL.createObjectURL(blob);

    set({
      batch: [], redaction, toast: null, vault: null, decrypted,
      file: null,
      name,
      mimeType: mimeType || 'image/png',
      sizeBytes: buffer.byteLength,
      originalBuffer: buffer,
      previewUrl,
      dimensions: null,
      inspectResult: null,
      rawPixels: null,
      processedBlob: null,
      processedUrl: null,
      processedMeta: null,
      isLoading: true,
      loadingLabel: 'Inspecting headers locally…',
      error: null,
    });

    const dimsPromise = readImageDimensionsFromUrl(previewUrl);

    try {
      const [dimensions, inspectResult] = await Promise.all([dimsPromise, imageEngine.inspectImage(buffer, name)]);
      if (myGen !== loadGeneration) return;

      if (!dimensions) {
        get().clearImage();
        set({
          isLoading: false,
          loadingLabel: '',
          error: 'Could not decode image preview. The file may be corrupted or an unsupported format.',
        });
        return;
      }

      set({
        dimensions,
        inspectResult,
        isLoading: false,
        loadingLabel: '',
      });
    } catch (err) {
      if (myGen !== loadGeneration) return;
      get().clearImage();
      set({
        isLoading: false,
        loadingLabel: '',
        error:
          err instanceof Error
            ? `Inspection failed: ${err.message}`
            : 'Unable to inspect this image locally.',
      });
    }
  },

  clearImage(): void {
    cancelUnlock();
    ++readGeneration;
    ++loadGeneration;
    decoding = undefined;
    terminateImageWorker();
    const prev = get();
    revokeUrl(prev.previewUrl);
    revokeUrl(prev.processedUrl);
    set({
      file: null,
      batch: [], redaction: null, toast: null, vault: null, decrypted: false,
      name: '',
      mimeType: '',
      sizeBytes: 0,
      originalBuffer: null,
      previewUrl: null,
      dimensions: null,
      inspectResult: null,
      rawPixels: null,
      processedBlob: null,
      processedUrl: null,
      processedMeta: null,
      isLoading: false,
      loadingLabel: '',
      error: null,
    });
  },

  setActiveTab(tab: WorkspaceTab): void {
    syncTabQueryParam(tab);
    if (tab === get().activeTab) return;
    ++tabGeneration;
    cancelUnlock();
    const { inspectResult, isLoading } = get();
    if ((inspectResult || get().vault) && isLoading) {
      ++readGeneration;
      ++loadGeneration;
      decoding = undefined;
      terminateImageWorker();
    }
    get().clearProcessedOutput();
    set({ batch: [], activeTab: tab, ...((inspectResult || get().vault) && { isLoading: false, loadingLabel: '', error: null }) });
  },

  setTheme(theme: ThemeMode): void {
    syncThemeAttribute(theme);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Ignore storage errors
    }
    set({ theme });
  },

  toggleTheme(): void {
    const next: ThemeMode = get().theme === 'light' ? 'dark' : 'light';
    get().setTheme(next);
  },

  setStageBackdrop(stageBackdrop: StageBackdrop): void {
    set({ stageBackdrop });
  },

  async ensureRawPixels(): Promise<RawPixelBuffer | null> {
    const { rawPixels, originalBuffer } = get();
    if (rawPixels) return rawPixels;
    if (!originalBuffer) return null;

    const myGen = loadGeneration;
    set({ isLoading: true, loadingLabel: 'Decoding raw RGBA pixels…', error: null });
    try {
      const request = decoding ??= imageEngine.decodeImageToPixels(originalBuffer);
      const decoded = await request;
      if (myGen !== loadGeneration) return null;
      set({ rawPixels: decoded, isLoading: false, loadingLabel: '' });
      return decoded;
    } catch (err) {
      if (myGen !== loadGeneration) return null;
      decoding = undefined;
      set({
        isLoading: false,
        loadingLabel: '',
        error: err instanceof Error ? err.message : 'Failed to decode raw pixel buffer.',
      });
      return null;
    }
  },

  setProcessedOutput(blob: Blob, meta: ProcessedMeta): void {
    const prevUrl = get().processedUrl;
    const nextUrl = URL.createObjectURL(blob);
    if (prevUrl && prevUrl !== nextUrl) {
      revokeUrl(prevUrl);
    }
    set({ processedBlob: blob, processedUrl: nextUrl, processedMeta: meta });
  },

  clearProcessedOutput(): void {
    revokeUrl(get().processedUrl);
    set({ processedBlob: null, processedUrl: null, processedMeta: null });
  },

  setLoading(isLoading: boolean, label = ''): void {
    set({ isLoading, loadingLabel: isLoading ? label : '' });
  },

  setError(error: string | null): void {
    set({ error });
  },

  showToast(text: string, tone: ToastMessage['tone'] = 'info'): void {
    const id = ++toastSeq;
    set({ toast: { id, text, tone } });
    window.setTimeout(() => {
      if (get().toast?.id === id) {
        set({ toast: null });
      }
    }, 3000);
  },

  dismissToast(): void {
    set({ toast: null });
  },

  resetWorker(): void {
    cancelUnlock();
    ++readGeneration;
    ++loadGeneration;
    decoding = undefined;
    terminateImageWorker();
    get().clearProcessedOutput();
    if (!get().dimensions || !get().inspectResult) return get().clearImage();
    set({
      revision: get().revision + 1,
      isLoading: false,
      loadingLabel: '',
      error: null,
    });
    get().showToast('Worker reset — ready', 'info');
  },
}));
