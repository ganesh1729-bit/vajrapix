import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import { imageEngine as engine, ARGON2_PRESETS, registerPasskeyForVault } from '../../workers/workerClient';
import { HTML_IMAGE_TYPES, type VaultLockKey, type VaultHeader } from '../../types/vault';

export interface Output { file: File; header?: VaultHeader; sanitized: boolean }
export type Format = 'vj' | 'vj.png' | 'html' | 'pdf';
export function htmlExportError(format: Format, sanitized: boolean, mimeType: string) {
  return format === 'html' && !sanitized && !HTML_IMAGE_TYPES.includes(mimeType)
    ? 'The HTML viewer cannot display this format. Enable “Sanitize pixels before locking” to convert it to PNG.'
    : null;
}

export async function seal(format: Format, passphrase: string, preset: keyof typeof ARGON2_PRESETS,
  biometric: boolean, recipient: string, sanitized: boolean, cover?: File): Promise<Output> {
  const { originalBuffer, dimensions, mimeType, name } = useWorkspaceStore.getState();
  if (!originalBuffer || !dimensions) throw new Error('Load an image first.');
  const error = htmlExportError(format, sanitized, mimeType);
  if (error) throw new Error(error);
  const native = format === 'vj' || format === 'vj.png';
  const passkey = native && biometric ? await registerPasskeyForVault() : undefined;
  try {
    const convert = sanitized || (format === 'pdf' && !['image/jpeg','image/png'].includes(mimeType));
    const imageBytes = convert ? (await engine.sanitizeImage(originalBuffer, {
      format: 'image/png', quality: 1,
    })).result.buffer : originalBuffer;
    const type = convert ? 'image/png' : mimeType;
    const output = (data: BlobPart, mime: string, header?: VaultHeader) => ({
      file: new File([data], 'locked.' + format, { type: mime }), sanitized: convert, header,
    });
    if (format === 'pdf') {
      const pdf = await engine.createEncryptedPdf({ imageBytes, mimeType: type === 'image/jpeg' ? type : 'image/png',
        userPassword: passphrase, ownerPassword: crypto.randomUUID(), pageFit: 'contain' });
      return output(pdf, 'application/pdf');
    }
    const keys: [VaultLockKey, ...VaultLockKey[]] = [
      { type: 'passphrase', passphrase, params: ARGON2_PRESETS[preset] },
    ];
    if (passkey) keys.push(passkey);
    if (native && recipient) keys.push({ type: 'x25519', recipientPublicKey: await engine.recipientBytes(recipient) });
    const { vaultBytes, header } = await engine.lockToVj({ keys, payload: {
      imageBytes, mimeType: type, ...dimensions, originalFilename: convert ? name.replace(/(\.[^.]*)?$/, '.png') : name,
      sanitized, createdAt: new Date().toISOString(),
    } });
    if (format === 'html') return output(await engine.createSelfDecryptingHtml({ vaultBytes }), 'text/html', header);
    if (format === 'vj.png') return output(await engine.createPolyglotPng({ vaultBytes,
      cover: cover ? { type: 'decoy', imageBytes: await cover.arrayBuffer() } : { type: 'auto-blur', imageBytes },
    }), 'image/png', header);
    return output(vaultBytes, 'application/octet-stream', header);
  } finally {
    if (passkey) new Uint8Array(passkey.prfOutput).fill(0);
  }
}
