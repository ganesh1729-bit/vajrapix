import { Upload } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import { isSupportedImageFile } from '../../utils/format';

interface DropzoneProps {
  className?: string;
  children?: React.ReactNode;
}

/**
 * Full-window drag-and-drop & global Ctrl+V paste layer.
 * Keeps drag overlay active even when an image is already loaded.
 */
export function GlobalDropOverlay() {
  const loadImageFile = useWorkspaceStore((s) => s.loadImageFile);
  const showToast = useWorkspaceStore((s) => s.showToast);
  const setError = useWorkspaceStore((s) => s.setError);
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

      const file = e.dataTransfer?.files?.[0];
      if (!file) return;
      if (!isSupportedImageFile(file)) {
        setError('Unsupported file type. Drop a PNG, JPEG, WebP, GIF, or BMP image.');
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
          if (!blob) continue;
          e.preventDefault();
          const ext = blob.type.split('/')[1] || 'png';
          const file = new File([blob], `pasted_screenshot.${ext}`, {
            type: blob.type,
          });
          showToast('Image pasted from clipboard', 'info');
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
  }, [loadImageFile, showToast, setError]);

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
            Drop image to analyze locally
          </p>
          <p className="tabular-mono text-xs text-ink-secondary">
            0 B uploaded · Processed in browser memory only
          </p>
        </div>
      </div>
    </div>
  );
}

/**
 * Reusable click-to-browse dropzone box (used in EmptyState and anywhere a file picker trigger fits).
 */
export function Dropzone({ className = '', children }: DropzoneProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const loadImageFile = useWorkspaceStore((s) => s.loadImageFile);
  const setError = useWorkspaceStore((s) => s.setError);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!isSupportedImageFile(file)) {
      setError('Unsupported file type. Select a PNG, JPEG, WebP, GIF, or BMP image.');
      return;
    }
    void loadImageFile(file);
  };

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => inputRef.current?.click()}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          inputRef.current?.click();
        }
      }}
      className={`cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${className}`}
    >
      <input
        ref={inputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif,image/bmp"
        onChange={handleChange}
        className="sr-only"
      />
      {children}
    </div>
  );
}
