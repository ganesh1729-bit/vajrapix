import { useLanguage } from '../../i18n';
import { useState } from 'react';
import { exhibits, poster, type Exhibit } from '../../config/showcase';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';

export function PhotoButton({ id, pill = false }: { id: Exhibit; pill?: boolean }) {
  const { t } = useLanguage();
  const [busy, setBusy] = useState(false);
  const loading = useWorkspaceStore(s => s.isLoading);
  async function open() {
    const initial = useWorkspaceStore.getState();
    setBusy(true);
    try {
      const { loadPhoto } = await import('../../utils/photoSample');
      const current = useWorkspaceStore.getState();
      if (initial.page !== current.page || initial.revision !== current.revision || current.isLoading) return;
      await loadPhoto(id);
    } catch {
      useWorkspaceStore.getState().setError('Sample unavailable. Choose a local image or reload.');
    } finally { setBusy(false); }
  }
  return <button disabled={busy || loading} onClick={open}
    className={'inline-flex items-center justify-center gap-2 text-sm font-semibold hover:underline disabled:opacity-60 ' +
      (pill ? 'rounded-full border border-border-subtle bg-surface-1 py-1 pe-3 ps-1' : 'min-h-11 rounded-control border border-border-subtle bg-surface-1 px-4')}>
    {pill && <img alt="" className="size-8 rounded-full object-cover" src={poster(id)} />}
    {busy ? t('Preparing…') : pill ? t(exhibits[id][1]) : t('Try with Sample Photo →')}
  </button>;
}
