import { beginUnlock, useWorkspaceStore } from '../../store/useWorkspaceStore';
import { derivePrfKey, imageEngine } from '../../workers/workerClient';
import type { VaultUnlockKey } from '../../types/vault';

export async function unlockVault(index: number, secret: string) {
  const { vault, activeTab, setError, setLoading, loadImageBuffer } = useWorkspaceStore.getState();
  if (!vault || activeTab !== 'vault') return;
  const { info: { header: { slots } }, bytes } = vault;
  const slot = slots[index] ?? slots[0];
  const current = beginUnlock();
  setError(null);
  setLoading(true, 'Authenticating vault…');
  let prf: ArrayBuffer | undefined;
  try {
    let key: VaultUnlockKey;
    if (slot.type === 'webauthn-prf') {
      prf = await derivePrfKey(slot.credentialId, slot.salt);
      key = { type: slot.type, credentialId: slot.credentialId, prfOutput: prf };
    } else if (slot.type === 'x25519') {
      key = { type: slot.type, recipientFingerprint: slot.recipientFingerprint,
        privateKey: await imageEngine.privateKey(secret.trim()) };
    } else key = { type: slot.type, passphrase: secret };
    if (!current()) return;
    const { payload } = await imageEngine.unlockFromVj({ vaultBytes: bytes, key });
    if (!current()) {
      new Uint8Array(payload.imageBytes).fill(0);
      return;
    }
    await loadImageBuffer(payload.imageBytes, payload.originalFilename, payload.mimeType, true);
  } catch (err) {
    if (!current()) return;
    setLoading(false);
    setError(err instanceof Error ? err.name === 'WrongCredentialsError'
      ? 'Wrong credentials or damaged key slot. Check your key and try again.' : err.message.replace(/passphrase/gi, 'password') : 'Unlock failed.');
  } finally {
    if (prf) new Uint8Array(prf).fill(0);
  }
}
