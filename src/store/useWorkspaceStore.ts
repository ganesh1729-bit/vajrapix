import type { RedactionReport } from '../types/v2';
import { loupeSize } from '../components/common/loupe';
import { VJ_SIGNATURE, type VaultInspectHeaderResult } from '../types/vault';
import {
  THEME_STORAGE_KEY, readImageDimensionsFromUrl,
  revokeUrl, syncThemeAttribute,
} from './workspaceBrowser';
import { currentPage, pushPage } from '../core/navigation/router';
import { tool, type PageId } from '../config/tools';
import { create } from 'zustand';
import type { ActiveTab, ImageDimensions, RawPixelBuffer } from '../types/image';
import type { InspectResponse } from '../workers/image.worker';
import { imageEngine, terminateImageWorker } from '../workers/workerClient';

export type WorkspaceTab = ActiveTab;
export type ThemeMode = 'light' | 'dark';
export interface SessionImage {
  previewUrl: string;
  originalBuffer: ArrayBuffer;
  dimensions: ImageDimensions;
  file: File | null;
  name: string;
  mimeType: string;
  sizeBytes: number;
  redaction: RedactionReport | null;
}

const SESSION_LIMIT = 10;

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
  page: PageId;
  navigate: (page: PageId, pop?: boolean) => void;
  collapsed: boolean;
  layers: boolean;
  preference: ThemeMode | 'system';
  loupeSize: number;
  configure: (changes: Partial<Pick<WorkspaceState, 'collapsed' | 'layers' | 'preference' | 'loupeSize'>>) => void;
  activeTab: WorkspaceTab;
  theme: ThemeMode;
  history: SessionImage[];
  layerIndex: number;
  cycleLayer: (step: 1 | -1) => Promise<void>;
  removeCurrentLayer: () => Promise<void>;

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
  loadImageBuffer: (buffer: ArrayBuffer, name: string, mimeType: string, decrypted?: boolean, redaction?: RedactionReport, restore?: SessionImage) => Promise<void>;
  clearImage: () => void;
  setActiveTab: (tab: WorkspaceTab) => void;
  setTheme: (theme: ThemeMode) => void;
  toggleTheme: () => void;
  selectImage: (url: string) => Promise<void>;
  removeImage: (url: string) => void;
  recoverImage: (error: string | null) => Promise<void>;
  ensureRawPixels: () => Promise<RawPixelBuffer | null>;
  setProcessedOutput: (blob: Blob, meta: ProcessedMeta) => void;
  clearProcessedOutput: () => void;
  setLoading: (isLoading: boolean, label?: string) => void;
  setError: (error: string | null) => void;
  showToast: (text: string, tone?: ToastMessage['tone']) => void;
  dismissToast: () => void;
  resetWorker: () => void;
}

function saved(key: string) {
  try { return window.localStorage.getItem(key); } catch { return null; }
}
const themeChoice = saved(THEME_STORAGE_KEY);
const preference = themeChoice === 'dark' || themeChoice === 'light' ? themeChoice : 'system';
const resolveTheme = (value: WorkspaceState['preference']) => value === 'system'
  ? globalThis.window?.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
  : value;
const initialTheme = resolveTheme(preference);
const page = currentPage();
function tabFor(id: PageId): WorkspaceTab | null {
  if (id === 'ai' || id === 'graph') return 'inspector';
  if (id === 'home' || id === 'privacy' || id === 'settings' || id === 'contact') return null;
  return id;
}
syncThemeAttribute(initialTheme);

export const useWorkspaceStore = create<WorkspaceState>((set, get) => ({
  batch: [],
  batchId: 0,
  setBatch: files => {
    if (files.length && !tabFor(get().page)) get().navigate('convert');
    set(state => ({ batch: files, batchId: state.batchId + 1 }));
  },
  redaction: null, revision: 0, vault: null, decrypted: false,
  file: null,
  name: '',
  mimeType: '',
  sizeBytes: 0,
  originalBuffer: null,
  previewUrl: null,
  dimensions: null,

  page, preference,
  loupeSize: loupeSize(saved('vajrapix.loupeSize')),
  collapsed: saved('vajrapix.collapsed') === 'true',
  layers: saved('vajrapix.layers') !== 'false',
  activeTab: tabFor(page) ?? 'inspector',
  theme: initialTheme,
  history: [], layerIndex: 0,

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

  async cycleLayer(step) {
    const { history, layerIndex } = get();
    if (!history.length) return;
    const target = history[step === 1 ? layerIndex % history.length : (layerIndex || history.length) - 1];
    if (target) await get().selectImage(target.previewUrl);
  },

  async removeCurrentLayer() {
    if (!get().history.length) return;
    // Skip re-inserting the outgoing image. The normal load path revokes its URL.
    set({ dimensions: null });
    await get().cycleLayer(1);
  },

  async selectImage(url) {
    const item = get().history.find(image => image.previewUrl === url);
    if (!item) return;
    await get().loadImageBuffer(item.originalBuffer, item.name, item.mimeType, false, item.redaction ?? undefined, item);
  },

  removeImage(url) {
    const { history, layerIndex } = get();
    const removed = history.findIndex(item => item.previewUrl === url);
    if (removed < 0) return;
    revokeUrl(url);
    set({ history: history.filter(item => item.previewUrl !== url),
      layerIndex: removed < layerIndex ? layerIndex - 1 : layerIndex });
  },

  async recoverImage(error) {
    const previous = get().history[0];
    if (!previous) {
      get().clearImage();
      set({ error });
      return;
    }
    // Do not push an interrupted or failed inspection back into the tray.
    set({ dimensions: null });
    const recovery = get().selectImage(previous.previewUrl);
    const current = workspaceGuard();
    await recovery;
    if (current()) set({ error });
  },

  async loadImageBuffer(buffer, name, mimeType, decrypted = false, redaction, restore) {
    if (!tabFor(get().page)) get().navigate('inspector');
    cancelUnlock();
    ++readGeneration;
    decoding = undefined;
    const prev = get();
    if (prev.originalBuffer) terminateImageWorker();
    const myGen = ++loadGeneration;
    // The active layer occupies a gap in the ordered list of other images.
    const history = [...prev.history];
    // Move ownership of the URL, never decoded buffers or processed exports.
    // Applying irreversible redaction must not leave the original in the tray.
    if (prev.previewUrl && prev.originalBuffer && prev.dimensions && !prev.decrypted && (restore || !redaction)) {
      history.splice(prev.layerIndex, 0, {
        previewUrl: prev.previewUrl, originalBuffer: prev.originalBuffer, dimensions: prev.dimensions,
        file: prev.file, name: prev.name, mimeType: prev.mimeType, sizeBytes: prev.sizeBytes, redaction: prev.redaction,
      });
    } else revokeUrl(prev.previewUrl);
    const layerIndex = restore ? history.indexOf(restore) : 0;
    if (restore) history.splice(layerIndex, 1);
    if (history.length >= SESSION_LIMIT) revokeUrl(history.pop()!.previewUrl);
    revokeUrl(prev.processedUrl);

    const previewUrl = restore?.previewUrl ?? URL.createObjectURL(new Blob([buffer], { type: mimeType || 'image/png' }));

    set({
      history, layerIndex, batch: [], redaction: redaction ?? null, toast: null, vault: null, decrypted,
      file: restore?.file ?? null,
      name,
      mimeType: mimeType || 'image/png',
      sizeBytes: buffer.byteLength,
      originalBuffer: buffer,
      previewUrl,
      dimensions: restore?.dimensions ?? null,
      inspectResult: null,
      rawPixels: null,
      processedBlob: null,
      processedUrl: null,
      processedMeta: null,
      isLoading: true,
      loadingLabel: 'Inspecting headers locally…',
      error: null,
    });

    const dimsPromise = restore?.dimensions ?? readImageDimensionsFromUrl(previewUrl);

    try {
      const [dimensions, inspectResult] = await Promise.all([dimsPromise, imageEngine.inspectImage(buffer, name, false)]);
      if (myGen !== loadGeneration) return;

      if (!dimensions) {
        return get().recoverImage('Could not decode image preview. The file may be corrupted or an unsupported format.');
      }

      set({
        dimensions,
        inspectResult: { ...inspectResult, dimensions },
        isLoading: false,
        loadingLabel: '',
      });
    } catch (err) {
      if (myGen !== loadGeneration) return;
      return get().recoverImage(err instanceof Error
        ? `Inspection failed: ${err.message}` : 'Unable to inspect this image locally.');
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
    for (const item of prev.history) revokeUrl(item.previewUrl);
    set({
      history: [], layerIndex: 0,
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
    get().navigate(tab);
  },

  navigate(page, pop = false) {
    if (!pop) pushPage(page);
    const prev = get();
    if (prev.page === page) return;
    const tab = tabFor(page) ?? prev.activeTab;
    if (tab === prev.activeTab && (!prev.isLoading || (tool(page).category === 'Tools' && !prev.vault))) {
      set({ page });
      return;
    }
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
    set({ page, ...(tab !== prev.activeTab && { batch: [] }), activeTab: tab, ...((inspectResult || get().vault) && { isLoading: false, loadingLabel: '', error: null }) });
  },

  setTheme(theme: ThemeMode): void {
    get().configure({ preference: theme });
  },

  configure(changes) {
    const theme = resolveTheme(changes.preference ?? get().preference);
    syncThemeAttribute(theme);
    for (const [key, value] of Object.entries(changes)) {
      try {
        window.localStorage.setItem(key === 'preference' ? THEME_STORAGE_KEY : 'vajrapix.' + key, String(value));
      } catch { /* Preferences remain usable in memory. */ }
    }
    set({ ...changes, theme });
  },

  toggleTheme(): void {
    const next: ThemeMode = get().theme === 'light' ? 'dark' : 'light';
    get().setTheme(next);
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
    if (!get().dimensions || !get().inspectResult) return void get().recoverImage(null);
    set({
      revision: get().revision + 1,
      isLoading: false,
      loadingLabel: '',
      error: null,
    });
    get().showToast('Worker reset — ready', 'info');
  },
}));
