import {
  Eraser,
  Lock,
  Moon,
  ScanEye,
  SearchCode,
  Stamp,
  Sun,
  X,
} from 'lucide-react';
import { useState } from 'react';
import { useWorkspaceStore, type WorkspaceTab } from '../../store/useWorkspaceStore';
import { ActionButton } from '../common/ActionButton';
import { Dropzone } from '../common/Dropzone';

const NAV_TABS: ReadonlyArray<{
  id: WorkspaceTab;
  label: string;
  Icon: typeof SearchCode;
}> = [
  { id: 'inspector', label: 'Inspector', Icon: SearchCode },
  { id: 'sanitizer', label: 'Sanitizer', Icon: Eraser },
  { id: 'forensics', label: 'Forensics', Icon: ScanEye },
  { id: 'watermark', label: 'Watermark', Icon: Stamp },
];

export function Navbar() {
  const activeTab = useWorkspaceStore((s) => s.activeTab);
  const setActiveTab = useWorkspaceStore((s) => s.setActiveTab);
  const theme = useWorkspaceStore((s) => s.theme);
  const toggleTheme = useWorkspaceStore((s) => s.toggleTheme);
  const previewUrl = useWorkspaceStore((s) => s.previewUrl);
  const name = useWorkspaceStore((s) => s.name);
  const clearImage = useWorkspaceStore((s) => s.clearImage);
  const [privacyOpen, setPrivacyOpen] = useState(false);

  return (
    <header className="sticky top-0 z-30 border-b border-border-ink bg-surface-0">
      <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
        {/* Brand Wordmark (user's exact SVG in public/logo.svg) */}
        <button
          type="button"
          onClick={() => setActiveTab('inspector')}
          aria-label="Vajrapix home"
          className="inline-flex items-center gap-2 rounded-control px-1.5 py-0.5 cursor-pointer focus-visible:outline-2 focus-visible:outline-accent"
        >
          <img
            src="/logo.svg"
            alt="Vajrapix"
            className="h-7 w-auto select-none"
          />
        </button>

        {/* 4 Feature Pill Tabs */}
        <nav
          aria-label="Vajrapix tools"
          className="order-3 flex w-full items-center justify-center gap-1.5 overflow-x-auto pb-0.5 lg:order-2 lg:w-auto lg:pb-0"
        >
          {NAV_TABS.map(({ id, label, Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => setActiveTab(id)}
                className={`inline-flex items-center gap-1.5 rounded-control border px-3.5 py-1.5 text-xs sm:text-sm font-semibold whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-accent text-accent-ink border-border-ink tactile-press-sm'
                    : 'bg-surface-1 text-ink-secondary border-transparent hover:bg-surface-2 hover:text-ink-primary'
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{label}</span>
              </button>
            );
          })}
        </nav>

        {/* Right Utility Cluster */}
        <div className="order-2 flex items-center gap-2 lg:order-3">
          {previewUrl && (
            <div className="hidden xl:flex items-center gap-1.5">
              <Dropzone className="inline-flex">
                <ActionButton variant="secondary" size="sm" tabIndex={-1}>
                  Replace
                </ActionButton>
              </Dropzone>
              <button
                type="button"
                onClick={clearImage}
                title={`Clear ${name}`}
                aria-label="Clear active image"
                className="inline-flex h-7 w-7 items-center justify-center rounded-control border border-border-ink bg-surface-1 text-ink-primary tactile-press-sm cursor-pointer"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          )}

          {/* Zero-Upload Privacy Proof Pill + Popover */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setPrivacyOpen((v) => !v)}
              aria-expanded={privacyOpen}
              className="inline-flex items-center gap-1.5 rounded-control border border-border-ink bg-surface-1 px-3 py-1.5 tabular-mono text-[11px] font-semibold text-ink-primary tactile-press-sm cursor-pointer"
            >
              <span className="h-2 w-2 rounded-control bg-accent" aria-hidden="true" />
              <span className="hidden sm:inline">0 B Uploaded · Local</span>
              <span className="sm:hidden">Local</span>
            </button>

            {privacyOpen && (
              <>
                <button
                  type="button"
                  aria-label="Close privacy details"
                  onClick={() => setPrivacyOpen(false)}
                  className="fixed inset-0 z-30 cursor-default"
                />
                <div
                  role="dialog"
                  aria-label="Zero-upload privacy guarantee"
                  className="absolute right-0 mt-2 z-40 w-72 rounded-table border border-border-ink bg-surface-1 p-4 text-left shadow-tactile"
                >
                  <div className="flex items-center gap-2 text-xs font-semibold text-ink-primary">
                    <Lock className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                    <span>Zero-Upload Architecture</span>
                  </div>
                  <p className="mt-1.5 text-xs text-ink-secondary leading-relaxed">
                    Every byte of your image stays in local RAM inside a sandboxed Web
                    Worker. A strict Content-Security-Policy blocks external uploads,
                    analytics, and remote fonts.
                  </p>
                  <div className="mt-3 flex items-center justify-between border-t border-border-subtle pt-2.5 tabular-mono text-[11px] text-ink-secondary">
                    <span>Network Uploads</span>
                    <span className="font-semibold text-accent">0 B</span>
                  </div>
                </div>
              </>
            )}
          </div>

          {/* Warm Paper / Obsidian Ink Theme Toggle */}
          <button
            type="button"
            onClick={toggleTheme}
            title={
              theme === 'light'
                ? 'Switch to Obsidian Ink (Dark)'
                : 'Switch to Warm Paper (Light)'
            }
            aria-label={theme === 'light' ? 'Enable dark theme' : 'Enable light theme'}
            className="inline-flex h-8 w-8 items-center justify-center rounded-control border border-border-ink bg-surface-1 text-ink-primary tactile-press-sm cursor-pointer"
          >
            {theme === 'light' ? (
              <Moon className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Sun className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>
    </header>
  );
}
