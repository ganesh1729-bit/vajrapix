import { AlertTriangle, CheckCircle2, Info, RotateCcw, X } from 'lucide-react';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import { ActionButton } from './ActionButton';
import { useLanguage } from '../../i18n';
import { useUpdatePrompt } from '../../pwa';

export function UpdateBanner({ visible }: { visible: boolean }) {
  const { t } = useLanguage();
  return <div role="status" aria-live="polite" aria-atomic="true">
    {visible && <div className="fixed top-5 left-1/2 z-[100] flex w-max max-w-[92vw] -translate-x-1/2 flex-wrap items-center justify-center gap-2 rounded-table border border-border-ink bg-surface-1 px-4 py-3 text-sm font-semibold text-ink-primary shadow-tactile">
      <span>{t('New version available · Refresh')}</span>
      <ActionButton size="sm" variant="primary" onClick={() => window.location.reload()}>{t('Reload')}</ActionButton>
      <ActionButton size="sm" variant="secondary" onClick={() => useUpdatePrompt.setState({ visible: false })}>
        {t('Dismiss')}
      </ActionButton>
    </div>}
  </div>;
}

export function ToastBanner() {
  const toast = useWorkspaceStore((s) => s.toast);
  const dismissToast = useWorkspaceStore((s) => s.dismissToast);

  if (!toast) return null;

  const toneClass =
    toast.tone === 'success'
      ? 'bg-accent-soft border-border-ink text-ink-primary'
      : toast.tone === 'danger'
        ? 'bg-danger-soft border-danger text-ink-primary'
        : 'bg-surface-1 border-border-ink text-ink-primary';

  const Icon =
    toast.tone === 'success'
      ? CheckCircle2
      : toast.tone === 'danger'
        ? AlertTriangle
        : Info;

  return (
    <div
      role="status"
      aria-live="polite"
      className="max-w-[90vw] w-max break-all fixed bottom-5 left-1/2 -translate-x-1/2 z-50 pointer-events-auto"
    >
      <div
        className={`inline-flex max-w-full items-center gap-2 rounded-control border px-4 py-2 text-xs font-semibold shadow-tactile ${toneClass}`}
      >
        <Icon className="h-3.5 w-3.5 shrink-0 text-ink-primary" aria-hidden="true" />
        <span>{toast.text}</span>
        <button
          type="button"
          onClick={dismissToast}
          aria-label="Dismiss notification"
          className="ml-1 inline-flex rounded-control p-0.5 text-ink-secondary hover:text-ink-primary cursor-pointer"
        >
          <X className="h-3 w-3" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

export function InlineErrorBanner() {
  const error = useWorkspaceStore((s) => s.error);
  const setError = useWorkspaceStore((s) => s.setError);
  const resetWorker = useWorkspaceStore((s) => s.resetWorker);

  if (!error) return null;

  return (
    <div
      role="alert"
      className="flex flex-wrap items-center justify-between gap-3 rounded-table border border-danger bg-danger-soft px-4 py-3 text-sm text-ink-primary"
    >
      <div className="flex items-start gap-2.5 min-w-0">
        <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-danger" aria-hidden="true" />
        <p className="text-xs sm:text-sm font-medium break-words">{error}</p>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        <ActionButton
          variant="secondary"
          size="sm"
          icon={<RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />}
          onClick={resetWorker}
        >
          Reset Worker
        </ActionButton>
        <button
          type="button"
          onClick={() => setError(null)}
          aria-label="Dismiss error"
          className="inline-flex h-7 w-7 items-center justify-center rounded-control border border-border-ink bg-surface-1 text-ink-primary hover:bg-surface-2 cursor-pointer"
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
