import type { ImageDimensions } from '../types/image';
import type { ThemeMode, WorkspaceTab } from './useWorkspaceStore';

const VALID_TABS: readonly WorkspaceTab[] = [
  'inspector',
  'sanitizer',
  'forensics',
  'watermark',
  'convert',
  'vault',
];

export const THEME_STORAGE_KEY = 'vajrapix-theme';

export function readInitialTheme(): ThemeMode {
  if (typeof window === 'undefined') return 'light';
  try {
    const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
    return stored === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

export function readInitialTab(): WorkspaceTab {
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

export function syncThemeAttribute(theme: ThemeMode): void {
  if (typeof document === 'undefined') return;
  if (theme === 'dark') {
    document.documentElement.setAttribute('data-theme', 'dark');
  } else {
    document.documentElement.removeAttribute('data-theme');
  }
}

export function syncTabQueryParam(tab: WorkspaceTab): void {
  if (typeof window === 'undefined') return;
  try {
    const url = new URL(window.location.href);
    url.searchParams.set('tab', tab);
    window.history.replaceState(null, '', url.toString());
  } catch {
    // Ignore history API errors
  }
}

export function revokeUrl(url: string | null): void {
  if (url) {
    URL.revokeObjectURL(url);
  }
}

export function readImageDimensionsFromUrl(url: string): Promise<ImageDimensions | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight });
    img.onerror = () => resolve(null);
    img.src = url;
  });
}
