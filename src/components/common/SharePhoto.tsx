import { useLanguage } from '../../i18n';
import { Share2 } from 'lucide-react';
import { useState } from 'react';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import { imageEngine } from '../../workers/workerClient';
import { ActionButton } from './ActionButton';

async function clipboardPng(blob: Blob) {
  if (blob.type === 'image/png') return blob;
  const data = await blob.arrayBuffer();
  // Our single-frame ICO embeds the complete PNG after its directory.
  if (blob.type === 'image/x-icon') return blob.slice(22, undefined, 'image/png');
  const pixels = await imageEngine.decodeImageToPixels(data);
  const png = await imageEngine.encodePixelsToImage(pixels, 'image/png');
  return new Blob([png], { type: 'image/png' });
}

export async function sharePhoto(blob: Blob, filename: string) {
  const files = [new File([blob], filename, { type: blob.type })];
  if (typeof navigator.share === 'function' && navigator.canShare?.({ files })) {
    try {
      await navigator.share({ files, title: filename });
      return;
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') return;
      if (!(error instanceof Error && error.name === 'NotSupportedError')) throw error;
    }
  }
  if (!navigator.clipboard?.write || typeof ClipboardItem === 'undefined') {
    throw new Error('Clipboard unavailable');
  }
  await navigator.clipboard.write([new ClipboardItem({ 'image/png': clipboardPng(blob) })]);
  useWorkspaceStore.getState().showToast('Image copied as PNG. Paste it to share.', 'success');
}

export function SharePhoto({ requireOutput = false, disabled = false }) {
  const { t } = useLanguage();
  const [busy, setBusy] = useState(false);
  const output = useWorkspaceStore(s => s.processedBlob);
  const meta = useWorkspaceStore(s => s.processedMeta);
  const loading = useWorkspaceStore(s => s.isLoading);
  const original = useWorkspaceStore(s => s.originalBuffer);
  const filename = useWorkspaceStore(s => s.name);
  const activeTab = useWorkspaceStore(s => s.activeTab);
  const exportOnly = requireOutput || activeTab === 'sanitizer' || activeTab === 'convert';
  const unavailable = disabled || loading || !original || (exportOnly && !output) || meta?.shareable === false;

  const handleShare = async () => {
    if (unavailable) return;
    const state = useWorkspaceStore.getState();
    const blob = output ?? state.file ?? new Blob([original], { type: state.mimeType });
    setBusy(true);
    try {
      await sharePhoto(blob, meta?.filename ?? filename);
    } catch {
      state.showToast('Sharing or copying failed. Download the image to share it manually.', 'danger');
    } finally {
      setBusy(false);
    }
  };

  return (
    <ActionButton size="sm" disabled={unavailable} isLoading={busy} onClick={handleShare}
      title={output ? meta?.filename : 'Original file including any embedded metadata'}
      icon={<Share2 size={15} />}>{t('Share Photo')}</ActionButton>
  );
}
