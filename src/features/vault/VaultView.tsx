import { useState } from 'react';
import { Lock, Unlock } from 'lucide-react';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import { derivePrfKey, imageEngine } from '../../workers/workerClient';
import type { VaultUnlockKey } from '../../types/vault';
import { LockPanel } from './LockPanel';
import { button, describe, field, primary, Secret, terminal } from './common';

function OpenPanel() {
  const { vault, name, setError, setLoading, isLoading, loadImageBuffer } = useWorkspaceStore();
  const [index, select] = useState(0);
  const [secret, change] = useState('');
  if (!vault) return null;
  const { info, bytes } = vault;
  const slots = info.header.slots;
  const slot = slots[index] ?? slots[0];
  async function open() {
    setError(null);
    setLoading(true, 'Authenticating vault…');
    let key: VaultUnlockKey | undefined;
    try {
      if (slot.type === 'webauthn-prf') {
        key = { type: slot.type, credentialId: slot.credentialId,
          prfOutput: await derivePrfKey(slot.credentialId, slot.salt) };
      } else if (slot.type === 'x25519') {
        key = { type: slot.type, recipientFingerprint: slot.recipientFingerprint,
          privateKey: await imageEngine.privateKey(secret.trim()) };
      } else key = { type: slot.type, passphrase: secret };
      const { payload } = await imageEngine.unlockFromVj({ vaultBytes: bytes, key });
      if (useWorkspaceStore.getState().vault !== vault) return;
      await loadImageBuffer(payload.imageBytes, payload.originalFilename, payload.mimeType, true);
    } catch (err) {
      if (useWorkspaceStore.getState().vault !== vault) return;
      setLoading(false);
      setError(err instanceof Error ? err.name === 'WrongCredentialsError'
        ? 'Wrong credentials or damaged key slot. Check your key and try again.' : err.message : 'Unlock failed.');
    } finally {
      if (key?.type === 'webauthn-prf') new Uint8Array(key.prfOutput).fill(0);
    }
  }
  return <form className="space-y-4" onSubmit={e => { e.preventDefault(); void open(); }}>
    <div className={terminal}>
      <div className="text-signal">[VJ01] ENCRYPTED VAULT DETECTED</div>
      <div>{name} · version {info.version}</div>
      {describe(info.header)}
      <div>AAD integrity · pending authentication</div>
    </div>
    <select aria-label="Unlock method" className={field} value={index}
      onChange={e => { select(Number(e.target.value)); change(''); setError(null); }}>
      {slots.map((item, i) => <option key={i} value={i}>
        {item.type === 'x25519' ? 'X25519 · ' + item.recipientFingerprint.slice(0, 12)
          : item.type === 'passphrase' ? 'Passphrase' : 'Biometric / Passkey'}
      </option>)}
    </select>
    {slot.type !== 'webauthn-prf' && <Secret value={secret} change={change}
      label={slot.type === 'passphrase' ? 'Passphrase' : 'X25519 private key · PKCS#8 base64url'} />}
    <button className={primary + ' w-full'} disabled={isLoading}>{isLoading ? 'Authenticating…' : 'Unlock image'}</button>
  </form>;
}

export function VaultView() {
  const { originalBuffer, decrypted, vault, previewUrl, error, isLoading, name,
    clearImage, loadImageFile, setActiveTab, setError, resetWorker } = useWorkspaceStore();
  const [unlock, mode] = useState(Boolean(decrypted || !originalBuffer));
  const opened = decrypted && originalBuffer && previewUrl;
  return <section className="space-y-4 rounded-panel border border-border-subtle bg-surface-1 p-4 text-sm">
    <div className="flex items-center justify-between gap-2">
      <h2 className="text-lg font-bold">Vault</h2>
      <div className="flex gap-1">
        {[false, true].map(v => <button key={String(v)} disabled={isLoading} aria-pressed={unlock === v}
          className={button + ' flex items-center gap-2 aria-pressed:bg-accent aria-pressed:text-accent-ink'}
          onClick={() => { mode(v); setError(null); }}>
          {v ? <Unlock size={14} /> : <Lock size={14} />}{v ? 'Unlock' : 'Lock'}
        </button>)}
      </div>
    </div>
    {!previewUrl && error && <p role="alert" className="text-danger">{error}</p>}
    {unlock && vault && <OpenPanel />}
    {unlock && opened && <>
      <div className={terminal + ' text-signal'}>[VJ01] OPEN · AAD integrity verified</div>
      <a className={primary + ' inline-block'} download={name} href={previewUrl}>Download Decrypted Image</a>
      <button className={button} onClick={() => setActiveTab('inspector')}>Inspect / Edit in Studio</button>
    </>}
    {!unlock && originalBuffer ? <LockPanel /> :
      <div className="space-y-2 text-xs text-ink-secondary">
        <p>{unlock ? 'Drop a .vj or .vj.png file here, or choose one below.' : 'Choose a photo to protect.'}</p>
        <input type="file" className={field} accept={unlock ? '.vj,.png' : 'image/*,.vj'}
          onChange={e => { const file = e.target.files?.[0]; if (file) void loadImageFile(file); e.target.value = ''; }} />
      </div>}
    {vault && <button className={button} onClick={isLoading ? resetWorker : clearImage}>{isLoading ? 'Cancel' : 'Clear vault'}</button>}
  </section>;
}
