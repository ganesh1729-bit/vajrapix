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
  return (
    <section className="mt-12">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h2 className="text-2xl font-bold tracking-tight">Share Vajrapix</h2>
        <ActionButton icon={<Share2 size={16} />} onClick={shareSite}>
          Share Website{typeof globalThis.navigator?.share !== 'function' && ' · Copy Link'}
        </ActionButton>
      </div>
      <footer className="mt-8 border-t border-border-subtle pt-4 text-center text-sm text-ink-secondary">
        Built by <a className="inline-flex min-h-11 items-center underline underline-offset-4" href="https://x.com/GaneshKagarwal"
          target="_blank" rel="noopener noreferrer">@GaneshKagarwal</a>
      </footer>
    </section>
  );
}
