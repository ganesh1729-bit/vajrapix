import { listenHistory } from './core/navigation/router';
import { PrivacyView } from './features/pages/PrivacyView';
import { ContactView } from './features/pages/ContactView';
import { SettingsView } from './features/pages/SettingsView';
import { useAiStore } from './store/useAiStore';
import { VaultView } from './features/vault/VaultView';
import { useFileLaunch } from './features/vault/useFileLaunch';
import { Component, useEffect, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import { ActionButton } from './components/common/ActionButton';
import { GlobalDropOverlay } from './components/common/Dropzone';
import { PanelCard } from './components/common/PanelCard';
import { InlineErrorBanner, ToastBanner } from './components/common/ToastBanner';
import { Navbar } from './components/layout/Navbar';
import { WorkspaceShell } from './components/layout/WorkspaceShell';
import { ConvertView } from './features/convert/ConvertView';
import { ForensicsView } from './features/forensics/ForensicsView';
import { InspectorView } from './features/inspector/InspectorView';
import { SanitizerView } from './features/sanitizer/SanitizerView';
import { WatermarkView } from './features/watermark/WatermarkView';
import { useWorkspaceStore, type WorkspaceTab } from './store/useWorkspaceStore';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

class AppErrorBoundary extends Component<{ children: ReactNode }, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, message: error.message || 'Unexpected rendering error.' };
  }

  componentDidCatch(_error: Error, _info: ErrorInfo): void {
    // Kept local: zero external telemetry
  }

  render() {
    if (!this.state.hasError) return this.props.children;
    return (
      <div className="flex min-h-screen items-center justify-center bg-surface-0 p-6">
        <PanelCard padding="lg" className="max-w-md space-y-4 text-center">
          <span className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-control border border-danger bg-danger-soft text-danger">
            <AlertTriangle className="h-5 w-5" aria-hidden="true" />
          </span>
          <div className="space-y-1">
            <h1 className="text-lg font-semibold text-ink-primary">
              Something went wrong locally
            </h1>
            <p className="text-xs text-ink-secondary">{this.state.message}</p>
          </div>
          <ActionButton
            variant="primary"
            icon={<RotateCcw className="h-4 w-4" aria-hidden="true" />}
            onClick={() => window.location.reload()}
          >
            Reload Workspace
          </ActionButton>
        </PanelCard>
      </div>
    );
  }
}

const TAB_KEY_MAP: Record<string, WorkspaceTab> = {
  '1': 'inspector',
  '2': 'sanitizer',
  '3': 'forensics',
  '4': 'watermark',
  '5': 'convert',
  '6': 'vault',
};

function ActiveToolPanel() {
  const activeTab = useWorkspaceStore((s) => s.activeTab);
  switch (activeTab) {
    case 'inspector':
      return <InspectorView />;
    case 'sanitizer':
      return <SanitizerView />;
    case 'forensics':
      return <ForensicsView />;
    case 'vault': return <VaultView />;
    case 'convert':
      return <ConvertView />;
    case 'watermark':
      return <WatermarkView />;
  }
}

export function App() {
  useFileLaunch();
  const page = useWorkspaceStore(s => s.page);
  useEffect(() => listenHistory(id => useWorkspaceStore.getState().navigate(id, true)), []);
  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const update = () => useWorkspaceStore.getState().configure({});
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);
  useEffect(() => {
    useAiStore.setState({ inspectorMode: page === 'ai' ? 'AI Detection' : page === 'graph' ? 'Graph & Map' : 'Overview' });
    window.scrollTo(0, 0);
  }, [page]);
  const vaultOnly = useWorkspaceStore(s => s.page === 'vault' && !s.previewUrl);
  const preview = useWorkspaceStore((s) => s.previewUrl);
  const revision = useWorkspaceStore((s) => s.revision);
  const ready = useWorkspaceStore((s) => Boolean(s.inspectResult && s.dimensions));
  useEffect(() => () => useWorkspaceStore.getState().clearImage(), []);
  const setActiveTab = useWorkspaceStore((s) => s.setActiveTab);
  const setError = useWorkspaceStore((s) => s.setError);

  // Global keyboard shortcuts: 1–6 switch tabs, Esc dismisses errors
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || useWorkspaceStore.getState().batch.length) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      const nextTab = TAB_KEY_MAP[e.key];
      if (nextTab) {
        setActiveTab(nextTab);
        return;
      }

      if (e.key === 'Escape') {
        setError(null);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [setActiveTab, setError]);

  return (
    <AppErrorBoundary>
      <div className="flex min-h-screen bg-surface-0 text-ink-primary">
        <Navbar>
          {page === 'privacy' || page === 'settings' || page === 'contact' ? (
            <main className="info-page w-full space-y-6 px-5 py-6 text-sm lg:px-8">
              <InlineErrorBanner />
              {page === 'privacy' ? <PrivacyView /> : page === 'settings' ? <SettingsView /> : <ContactView />}
            </main>
          ) : vaultOnly ? (
            <main className="mx-auto w-full max-w-xl px-4 py-8">
              <VaultView key={revision} />
            </main>
          ) : (
            <WorkspaceShell>
              {ready && <ActiveToolPanel key={String(preview) + revision} />}
            </WorkspaceShell>
          )}
        </Navbar>
        <GlobalDropOverlay />
        <ToastBanner />
      </div>
    </AppErrorBoundary>
  );
}

export default App;
