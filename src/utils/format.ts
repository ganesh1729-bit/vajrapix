import { saveFile } from '../lib/nativeBridge';

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatMimeShort(mimeType: string): string {
  const lower = mimeType.toLowerCase();
  if (lower === 'image/x-icon') return 'ICO';
  if (lower.includes('png')) return 'PNG';
  if (lower.includes('jpeg') || lower.includes('jpg')) return 'JPEG';
  if (lower.includes('webp')) return 'WebP';
  if (lower.includes('gif')) return 'GIF';
  if (lower.includes('bmp')) return 'BMP';
  return mimeType.replace('image/', '').toUpperCase() || 'IMAGE';
}

export function stripFileExtension(filename: string): string {
  const idx = filename.lastIndexOf('.');
  return idx > 0 ? filename.slice(0, idx) : filename;
}

export function isSupportedImageFile(file: File): boolean {
  if (file.type) return /^image\/(png|jpeg|webp|gif|bmp)$/i.test(file.type);
  return /\.(png|jpe?g|webp|gif|bmp)$/i.test(file.name);
}

export function extensionForMime(mimeType: string): string {
  const lower = mimeType.toLowerCase();
  if (lower === 'image/x-icon') return 'ico';
  if (lower.includes('jpeg') || lower.includes('jpg')) return 'jpg';
  if (lower.includes('webp')) return 'webp';
  return 'png';
}

export function downloadBlob(blob: Blob, filename: string): void {
  void saveFile(blob, filename).catch(async () => {
    const { useWorkspaceStore } = await import('../store/useWorkspaceStore');
    const { translate } = await import('../i18n');
    useWorkspaceStore.getState().showToast(translate('native.error'), 'danger');
  });
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall back below
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', 'true');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export function rawPixelsToPngBlob(
  pixels: { data: Uint8ClampedArray; width: number; height: number }
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const canvas = document.createElement('canvas');
    canvas.width = pixels.width;
    canvas.height = pixels.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      reject(new Error('Canvas 2D context is unavailable.'));
      return;
    }
    const imgData = new ImageData(
      new Uint8ClampedArray(pixels.data),
      pixels.width,
      pixels.height
    );
    ctx.putImageData(imgData, 0, 0);
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Failed to encode PNG preview.'))),
      'image/png'
    );
  });
}

export function generateSafeFilename(extension: string): string {
  const bytes = new Uint8Array(4);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  }
  const id = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `clean-image-${id}.${extension}`;
}

