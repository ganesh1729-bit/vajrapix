import { ImageTray } from '../common/ImageTray';
import { StageOverlay } from '../common/stageOverlay';
import { useState, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import { ActionButton } from '../common/ActionButton';
import { CanvasViewport } from '../common/CanvasViewport';
import { Dropzone } from '../common/Dropzone';
import { EmptyState } from '../common/EmptyState';
import { InlineErrorBanner } from '../common/ToastBanner';

interface WorkspaceShellProps {
  children: ReactNode;
}

export function WorkspaceShell({ children }: WorkspaceShellProps) {
  const [overlay, setOverlay] = useState<HTMLDivElement | null>(null);
  const previewUrl = useWorkspaceStore((s) => s.previewUrl);
  const clearImage = useWorkspaceStore((s) => s.clearImage);

  return (
    <main className="mx-auto flex w-full max-w-[1440px] flex-1 flex-col min-w-0 gap-3 px-2 py-3 sm:px-6 sm:py-5">
      <InlineErrorBanner />

      {!previewUrl ? (
        <EmptyState />
      ) : (
        <div className="grid items-start grid-cols-1 gap-2 lg:gap-4 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:items-start">
          <div className="min-w-0 lg:sticky lg:top-4 xl:top-20">
            <CanvasViewport overlayRef={setOverlay} key={previewUrl} />
            <ImageTray />
          </div>

          <aside className="flex flex-col gap-4">
            {/* Compact Replace / Clear bar visible below xl */}
            <div className="flex items-center justify-end gap-2 xl:hidden">
              <Dropzone className="inline-flex bg-surface-1">Load New
              </Dropzone>
              <ActionButton
                variant="ghost"
                size="sm"
                icon={<X className="h-3.5 w-3.5" aria-hidden="true" />}
                onClick={clearImage}
              >
                Clear
              </ActionButton>
            </div>
            <StageOverlay.Provider value={overlay}>{children}</StageOverlay.Provider>
          </aside>
        </div>
      )}
    </main>
  );
}
