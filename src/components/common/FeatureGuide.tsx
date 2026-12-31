import { useLanguage } from '../../i18n';
import { Share2 } from 'lucide-react';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import { copyTextToClipboard } from '../../utils/format';
import { ActionButton } from './ActionButton';

async function shareSite() {
  const url = window.location.href;
  if (typeof globalThis.navigator?.share === 'function') {
    try {
      await navigator.share({ title: 'vajrapix',
        text: 'Offline-first local image forensics, privacy sanitizer & format converter.', url });
      return;
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') return;
    }
  }
  const ok = await copyTextToClipboard(url);
  useWorkspaceStore.getState().showToast(ok ? 'Website link copied' : 'Copy the link from your address bar.',
    ok ? 'success' : 'info');
}

export function FeatureGuide() {
  const { t } = useLanguage();
  return (
    <section className="mt-12">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h2 className="text-2xl font-bold tracking-tight">{t('Share Vajrapix')}</h2>
        <ActionButton icon={<Share2 size={16} />} onClick={shareSite}>
          {t('Share Website')}{typeof globalThis.navigator?.share !== 'function' && ' · ' + t('Copy Link')}
        </ActionButton>
      </div>
    </section>
  );
}
