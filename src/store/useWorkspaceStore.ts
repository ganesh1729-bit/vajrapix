import { create } from 'zustand';
import type { ImageDimensions, RawPixelBuffer } from '../types/image';
import type { InspectResponse } from '../workers/image.worker';
import { imageEngine, terminateImageWorker } from '../workers/workerClient';

export type WorkspaceTab = 'inspector' | 'sanitizer' | 'forensics' | 'watermark';
export type ThemeMode = 'light' | 'dark';
export type StageBackdrop = 'dark' | 'paper' | 'checker';

export interface ProcessedMeta {
  label: string;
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

const VALID_TABS: readonly WorkspaceTab[] = [
  'inspector',
  'sanitizer',
  'forensics',
  'watermark',
];

const THEME_STORAGE_KEY = 'vajrapix-theme';

function readInitialTheme(): ThemeMode {
  if (typeof window === 'undefined') return 'light';
  try {
    const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
    return stored === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

function readInitialTab(): WorkspaceTab {
  if (typeof window === 'undefined') return 'inspector';
  try {
    const param = new URLSearchParams(window.location.search).get('tab');
    if (param && (VALID_TABS as readonly string[]).includes(param)) {
      return param as WorkspaceTab;
    }
  } catch {
    // Ignore URL errors
  }
  return 'inspector';
}

function syncThemeAttribute(theme: ThemeMode): void {
  if (typeof document === 'undefined') return;
  if (theme === 'dark') {
    document.documentElement.setAttribute('data-theme', 'dark');
  } else {
    document.documentElement.removeAttribute('data-theme');
  }
}

function syncTabQueryParam(tab: WorkspaceTab): void {
  if (typeof window === 'undefined') return;
  try {
    const url = new URL(window.location.href);
    url.searchParams.set('tab', tab);
    window.history.replaceState(null, '', url.toString());
  } catch {
    // Ignore history API errors
  }
}

function revokeUrl(url: string | null): void {
  if (url) {
    URL.revokeObjectURL(url);
  }
}

function readImageDimensionsFromUrl(url: string): Promise<ImageDimensions | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight });
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

let toastSeq = 1;
let loadGeneration = 0;

interface WorkspaceState {
  // Active image session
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
  processedUrl: string | null;
  processedMeta: ProcessedMeta | null;

  // UX feedback
  isLoading: boolean;
  loadingLabel: string;
  error: string | null;
  toast: ToastMessage | null;

  // Actions
  loadImageFile: (file: File) => Promise<void>;
  loadImageBuffer: (buffer: ArrayBuffer, name: string, mimeType: string) => Promise<void>;
  clearImage: () => void;
  setActiveTab: (tab: WorkspaceTab) => void;
  setTheme: (theme: ThemeMode) => void;
  toggleTheme: () => void;
  setStageBackdrop: (backdrop: StageBackdrop) => void;
  ensureRawPixels: () => Promise<RawPixelBuffer | null>;
  setProcessedOutput: (blobOrUrl: Blob | string, meta: ProcessedMeta) => void;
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
  processedUrl: null,
  processedMeta: null,

  isLoading: false,
  loadingLabel: '',
  error: null,
  toast: null,

  async loadImageFile(file: File): Promise<void> {
    try {
      const buffer = await file.arrayBuffer();
      const mimeType = file.type || 'image/png';
      await get().loadImageBuffer(buffer, file.name || 'image.png', mimeType);
      set({ file });
    } catch (err) {
      set({
        isLoading: false,
        loadingLabel: '',
        error: err instanceof Error ? err.message : 'Failed to read the selected file.',
      });
    }
  },

  async loadImageBuffer(buffer: ArrayBuffer, name: string, mimeType: string): Promise<void> {
    const myGen = ++loadGeneration;
    const prev = get();
    revokeUrl(prev.previewUrl);
    revokeUrl(prev.processedUrl);

    const clonedBuffer = buffer.slice(0);
    const blob = new Blob([clonedBuffer], { type: mimeType || 'image/png' });
    const previewUrl = URL.createObjectURL(blob);

    set({
      file: null,
      name,
      mimeType: mimeType || 'image/png',
      sizeBytes: clonedBuffer.byteLength,
      originalBuffer: clonedBuffer,
      previewUrl,
      dimensions: null,
      inspectResult: null,
      rawPixels: null,
      processedUrl: null,
      processedMeta: null,
      isLoading: true,
      loadingLabel: 'Inspecting headers locally…',
      error: null,
    });

    const dimsPromise = readImageDimensionsFromUrl(previewUrl);
    const inspectPromise = imageEngine.inspectImage(clonedBuffer);

    try {
      const [dimensions, inspectResult] = await Promise.all([dimsPromise, inspectPromise]);
      if (myGen !== loadGeneration) return;

      if (!dimensions) {
        set({
          isLoading: false,
          loadingLabel: '',
          inspectResult,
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
      get().showToast(`Loaded ${name} locally`, 'success');
    } catch (err) {
      if (myGen !== loadGeneration) return;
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
    ++loadGeneration;
    const prev = get();
    revokeUrl(prev.previewUrl);
    revokeUrl(prev.processedUrl);
    set({
      file: null,
      name: '',
      mimeType: '',
      sizeBytes: 0,
      originalBuffer: null,
      previewUrl: null,
      dimensions: null,
      inspectResult: null,
      rawPixels: null,
      processedUrl: null,
      processedMeta: null,
      isLoading: false,
      loadingLabel: '',
      error: null,
    });
  },

  setActiveTab(tab: WorkspaceTab): void {
    syncTabQueryParam(tab);
    set({ activeTab: tab });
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
      const decoded = await imageEngine.decodeImageToPixels(originalBuffer);
      if (myGen !== loadGeneration) return null;
      set({ rawPixels: decoded, isLoading: false, loadingLabel: '' });
      return decoded;
    } catch (err) {
      if (myGen !== loadGeneration) return null;
      set({
        isLoading: false,
        loadingLabel: '',
        error: err instanceof Error ? err.message : 'Failed to decode raw pixel buffer.',
      });
      return null;
    }
  },

  setProcessedOutput(blobOrUrl: Blob | string, meta: ProcessedMeta): void {
    const prevUrl = get().processedUrl;
    const nextUrl = typeof blobOrUrl === 'string' ? blobOrUrl : URL.createObjectURL(blobOrUrl);
    if (prevUrl && prevUrl !== nextUrl) {
      revokeUrl(prevUrl);
    }
    set({ processedUrl: nextUrl, processedMeta: meta });
  },

  clearProcessedOutput(): void {
    revokeUrl(get().processedUrl);
    set({ processedUrl: null, processedMeta: null });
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
    ++loadGeneration;
    terminateImageWorker();
    set({
      isLoading: false,
      loadingLabel: '',
      error: null,
    });
    get().showToast('Worker reset — ready', 'info');
  },
}));
