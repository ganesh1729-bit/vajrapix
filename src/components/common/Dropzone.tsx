import { useLanguage } from '../../i18n';
import { Upload } from 'lucide-react';
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import { isNative } from '../../lib/nativeBridge';
import { isSupportedImageFile } from '../../utils/format';

const BatchDialog = lazy(() => import('./BatchDialog').then(m => ({ default: m.BatchDialog })));

function acceptsFile(file: File) {
  return /\.vj(\.png)?$/i.test(file.name) || isSupportedImageFile(file);
}

interface DropzoneProps {
  triggerRef?: React.Ref<HTMLButtonElement>;
  className?: string;
  children?: React.ReactNode;
}

/**
 * Full-window drag-and-drop & global Ctrl+V paste layer.
 * Keeps drag overlay active even when an image is already loaded.
 */
export function GlobalDropOverlay() {
  const { t } = useLanguage();
  const loadImageFile = useWorkspaceStore((s) => s.loadImageFile);
  const showToast = useWorkspaceStore((s) => s.showToast);
  const setError = useWorkspaceStore((s) => s.setError);
  const batchId = useWorkspaceStore(s => s.batchId);
  const batch = useWorkspaceStore(s => s.batch);
  const setBatch = useWorkspaceStore(s => s.setBatch);
  const [isDragging, setIsDragging] = useState(false);
  const depthRef = useRef(0);

  useEffect(() => {
    const onDragEnter = (e: DragEvent) => {
      if (!e.dataTransfer?.types.includes('Files')) return;
      e.preventDefault();
      depthRef.current += 1;
      setIsDragging(true);
    };

    const onDragOver = (e: DragEvent) => {
      if (!e.dataTransfer?.types.includes('Files')) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
    };

    const onDragLeave = (e: DragEvent) => {
      if (!e.dataTransfer?.types.includes('Files')) return;
      e.preventDefault();
      depthRef.current = Math.max(0, depthRef.current - 1);
      if (depthRef.current === 0) setIsDragging(false);
    };

    const onDrop = (e: DragEvent) => {
      e.preventDefault();
      depthRef.current = 0;
      setIsDragging(false);

      if (e.dataTransfer && e.dataTransfer.files.length > 1) {
        setBatch(Array.from(e.dataTransfer.files));
        return;
      }
      const file = e.dataTransfer?.files?.[0];
      if (!file) return;
      if (!acceptsFile(file)) {
        setError(t('Unsupported file type. Choose a PNG, JPEG, WebP, GIF, BMP image, or .vj vault.'));
        return;
      }
      void loadImageFile(file);
    };

    const onPaste = (e: ClipboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }

      const items = e.clipboardData?.items;
      if (!items) return;

      for (const item of items) {
        if (item.type.startsWith('image/')) {
          const blob = item.getAsFile();
          if (!blob || !isSupportedImageFile(blob)) continue;
          e.preventDefault();
          const ext = blob.type.split('/')[1] || 'png';
          const file = new File([blob], `pasted_screenshot.${ext}`, {
            type: blob.type,
          });
          showToast(t('Image pasted from clipboard'), 'info');
          void loadImageFile(file);
          return;
        }
      }
    };

    window.addEventListener('dragenter', onDragEnter);
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('dragleave', onDragLeave);
    window.addEventListener('drop', onDrop);
    window.addEventListener('paste', onPaste);

    return () => {
      window.removeEventListener('dragenter', onDragEnter);
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('dragleave', onDragLeave);
      window.removeEventListener('drop', onDrop);
      window.removeEventListener('paste', onPaste);
    };
  }, [loadImageFile, showToast, setError, setBatch, t]);

  if (batch.length) return <Suspense fallback={<p role="status">{t('Opening batch…')}</p>}><BatchDialog key={batchId} files={batch} close={() => setBatch([])} /></Suspense>;
  if (!isDragging) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-surface-0/92 p-6 pointer-events-none"
      aria-live="assertive"
    >
      <div className="flex flex-col items-center justify-center gap-4 w-full max-w-xl rounded-panel border-2 border-dashed border-border-ink bg-surface-1 px-8 py-14 text-center shadow-tactile">
        <span className="inline-flex h-14 w-14 items-center justify-center rounded-control border border-border-ink bg-accent text-accent-ink">
          <Upload className="h-6 w-6" aria-hidden="true" />
        </span>
        <div className="space-y-1">
          <p className="text-lg font-semibold tracking-tight text-ink-primary">
            {t('Drop images to process locally')}
          </p>
          <p className="tabular-mono text-xs text-ink-secondary">
            {t(isNative() ? 'native.local' : '0 B uploaded · Processed in browser memory only')}
          </p>
        </div>
      </div>
    </div>
  );
}

/**
 * Reusable click-to-browse trigger for the homepage and tools.
 */
export function Dropzone({ className = '', children, triggerRef }: DropzoneProps) {
  const { t } = useLanguage();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const loadImageFile = useWorkspaceStore((s) => s.loadImageFile);
  const setError = useWorkspaceStore((s) => s.setError);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    const file = files[0];
    e.target.value = '';
    if (files.length > 1) return useWorkspaceStore.getState().setBatch(files);
    if (!file) return;
    if (!acceptsFile(file)) {
      setError(t('Unsupported file type. Choose a PNG, JPEG, WebP, GIF, BMP image, or .vj vault.'));
      return;
    }
    void loadImageFile(file);
  };

  return (
    <>
      <input ref={inputRef} type="file" multiple hidden
        accept="image/png,image/jpeg,image/webp,image/gif,image/bmp,.vj"
        onChange={handleChange} />
      <button ref={triggerRef} type="button" onClick={() => inputRef.current?.click()}
        className={`min-h-10 items-center justify-center rounded-control border border-border-ink px-4 py-2 text-sm font-semibold ${className}`}>
        {children === 'Change Image' ? t('Change Image') : children ?? t('Choose image')}
      </button>
      {children !== 'Change Image' && <button type="button" className="min-h-10 rounded-control border border-border-subtle bg-surface-2 px-2 text-xs font-semibold sm:px-3 sm:text-sm"
        title={t('Select two or more images for a local ZIP')} onClick={() => inputRef.current?.click()}>{t('+ Add more images')}</button>}
    </>
  );
}
