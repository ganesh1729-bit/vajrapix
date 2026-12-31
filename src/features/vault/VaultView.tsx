import { downloadBlob } from '../../utils/format';
import { useLanguage } from '../../i18n';
import { useLayoutEffect, useState } from 'react';
import { Lock, Unlock } from 'lucide-react';
import { cancelUnlock, useWorkspaceStore } from '../../store/useWorkspaceStore';
import { unlockVault } from './unlock';
import { LockPanel } from './LockPanel';
import { button, describe, field, primary, Secret, terminal } from './common';

function OpenPanel() {
  const { t } = useLanguage();
  const { vault, name, setError, isLoading } = useWorkspaceStore();
  const [index, select] = useState(0);
  const [secret, change] = useState('');
  if (!vault) return null;
  const { info } = vault;
  const slots = info.header.slots;
  const slot = slots[index] ?? slots[0];
  return <form className="space-y-4" onSubmit={e => { e.preventDefault(); void unlockVault(index, secret); }}>
    <div className={terminal}>
      <div className="text-signal">[VJIM] ENCRYPTED VAULT DETECTED</div>
      <div>{name} · version {info.version}</div>
      {describe(info.header)}
      <div>AAD integrity · pending authentication</div>
    </div>
    <select aria-label="Unlock method" className={field} value={index}
      onChange={e => { select(Number(e.target.value)); change(''); setError(null); }}>
      {slots.map((item, i) => <option key={i} value={i}>
        {item.type === 'x25519' ? 'X25519 · ' + item.recipientFingerprint.slice(0, 12)
          : item.type === 'passphrase' ? t('Password') : t('Biometric / Passkey')}
      </option>)}
    </select>
    {slot.type !== 'webauthn-prf' && <Secret value={secret} change={change}
      label={slot.type === 'passphrase' ? t('Password') : 'X25519 private key · PKCS#8 base64url'} />}
    <button className={primary + ' w-full'} disabled={isLoading}>{isLoading ? 'Authenticating…' : t('Unlock image')}</button>
  </form>;
}

export function VaultView() {
  const { t } = useLanguage();
  useLayoutEffect(() => cancelUnlock, []);
  const { originalBuffer, decrypted, vault, previewUrl, error, isLoading, name,
    clearImage, loadImageFile, setActiveTab, setError, resetWorker } = useWorkspaceStore();
  const [unlock, mode] = useState(Boolean(decrypted || !originalBuffer));
  const opened = decrypted && originalBuffer && previewUrl;
  return <section className="space-y-4 rounded-panel border border-border-subtle bg-surface-1 p-4 text-sm">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="text-lg font-bold">{t('Vault')}</h2>
      <div className="flex gap-1">
        {[false, true].map(v => <button key={String(v)} disabled={isLoading} aria-pressed={unlock === v}
          className={button + ' flex items-center gap-2 aria-pressed:bg-accent aria-pressed:text-accent-ink'}
          onClick={() => { mode(v); setError(null); }}>
          {v ? <Unlock size={14} /> : <Lock size={14} />}{v ? t('Unlock') : t('Lock')}
        </button>)}
      </div>
    </div>
    {!previewUrl && error && <p role="alert" className="text-danger">{error}</p>}
    {unlock && vault && <OpenPanel />}
    {unlock && opened && <>
      <div className={terminal + ' text-signal'}>[VJIM] OPEN · AAD integrity verified</div>
      <button className={primary} onClick={() => downloadBlob(new Blob([originalBuffer], { type: useWorkspaceStore.getState().mimeType }), name)}>{t('Download Decrypted Image')}</button>
      <button className={button} onClick={() => setActiveTab('inspector')}>{t('Inspect / Edit in Studio')}</button>
    </>}
    {!unlock && originalBuffer ? <LockPanel /> :
      <div className="space-y-2 text-xs text-ink-secondary">
        <p>{unlock ? t('Drop a .vj or .vj.png file here, or choose one below.') : t('Choose a photo to protect') + '.'}</p>
        <input type="file" className={field} accept={unlock ? '.vj,.png' : 'image/*,.vj'}
          onChange={e => { const file = e.target.files?.[0]; if (file) void loadImageFile(file); e.target.value = ''; }} />
      </div>}
    {vault && <button className={button} onClick={isLoading ? resetWorker : clearImage}>{isLoading ? t('Cancel') : t('Clear vault')}</button>}
  </section>;
}
