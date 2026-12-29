import type { ReactNode } from 'react';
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
  const previewUrl = useWorkspaceStore((s) => s.previewUrl);
  const clearImage = useWorkspaceStore((s) => s.clearImage);

  return (
    <main className="mx-auto flex w-full max-w-[1600px] flex-1 flex-col gap-4 px-4 py-4 sm:px-6 sm:py-5">
      <InlineErrorBanner />

      {!previewUrl ? (
        <EmptyState />
      ) : (
        <div className="grid flex-1 grid-cols-1 gap-4 lg:grid-cols-12 lg:items-start">
          {/* Left Optical Viewport (~62%) */}
          <div className="lg:col-span-7 xl:col-span-8 lg:sticky lg:top-[76px] lg:h-[calc(100vh-110px)]">
            <CanvasViewport />
          </div>

          {/* Right Active Tool Panel (~38%) */}
          <aside className="flex flex-col gap-3 lg:col-span-5 xl:col-span-4">
            {/* Compact Replace / Clear bar visible below xl */}
            <div className="flex items-center justify-end gap-2 xl:hidden">
              <Dropzone className="inline-flex">
                <ActionButton variant="secondary" size="sm" tabIndex={-1}>
                  Load New
                </ActionButton>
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
            {children}
          </aside>
        </div>
      )}
    </main>
  );
}
