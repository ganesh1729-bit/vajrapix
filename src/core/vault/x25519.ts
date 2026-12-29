import { VJ_MAGIC, VJ_DEK_BYTES, VJ_IV_BYTES, type X25519Slot } from '../../types/vault';

export function toBase64Url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

export function fromBase64Url(value: string): Uint8Array<ArrayBuffer> {
  if (!value || !/^[A-Za-z0-9_-]+$/.test(value)) throw new Error('Invalid base64url.');
  const bytes = Uint8Array.from(atob(value.replaceAll('-', '+').replaceAll('_', '/')), c => c.charCodeAt(0));
  if (toBase64Url(bytes) !== value) {
    bytes.fill(0);
    throw new Error('Noncanonical base64url.');
  }
  return bytes;
}

export async function generateX25519KeyPair(extractable = true): Promise<CryptoKeyPair> {
  try {
    return await crypto.subtle.generateKey({ name: 'X25519' }, extractable, ['deriveBits']) as CryptoKeyPair;
  } catch (cause) {
    throw new Error('X25519 is unavailable here. Use a supported browser or a passphrase slot.', { cause });
  }
}

export async function isX25519Supported(): Promise<boolean> {
  try { await generateX25519KeyPair(false); return true; } catch { return false; }
}

export async function exportX25519KeyPair(pair: CryptoKeyPair) {
  const publicKey = await crypto.subtle.exportKey('raw', pair.publicKey);
  const privateKey = await crypto.subtle.exportKey('pkcs8', pair.privateKey);
  return { publicKey, privateKey };
}

export function importX25519PublicKey(raw: ArrayBuffer) {
  return crypto.subtle.importKey('raw', raw, 'X25519', true, []);
}

export async function importX25519KeyPair(keys: { publicKey: ArrayBuffer; privateKey: ArrayBuffer }): Promise<CryptoKeyPair> {
  try {
    const publicKey = await importX25519PublicKey(keys.publicKey);
    const privateKey = await crypto.subtle.importKey('pkcs8', keys.privateKey, 'X25519', false, ['deriveBits']);
    return { publicKey, privateKey };
  } finally {
    new Uint8Array(keys.privateKey).fill(0);
  }
}

export async function recipientFingerprint(publicKey: ArrayBuffer) {
  return toBase64Url(new Uint8Array(await crypto.subtle.digest('SHA-256', publicKey)));
}

async function deriveWrappingKey(privateKey: CryptoKey, peer: ArrayBuffer, fingerprint: string) {
  const publicKey = await importX25519PublicKey(peer);
  const secret = new Uint8Array(await crypto.subtle.deriveBits({ name: 'X25519', public: publicKey }, privateKey, 256));
  try {
    const material = await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveKey']);
    return await crypto.subtle.deriveKey({
      name: 'HKDF', hash: 'SHA-256', salt: fromBase64Url(fingerprint),
      info: new TextEncoder().encode(VJ_MAGIC + '/X25519/DEK'),
    }, material, { name: 'AES-GCM', length: VJ_DEK_BYTES * 8 }, false, ['encrypt', 'decrypt']);
  } finally {
    secret.fill(0);
  }
}

export async function wrapDek(key: CryptoKey, dek: Uint8Array<ArrayBuffer>) {
  const iv = crypto.getRandomValues(new Uint8Array(VJ_IV_BYTES));
  const wrapped = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, dek);
  return { wrapIv: toBase64Url(iv), wrappedDek: toBase64Url(new Uint8Array(wrapped)) };
}

export async function unwrapDek(key: CryptoKey, slot: { wrapIv: string; wrappedDek: string }) {
  const iv = fromBase64Url(slot.wrapIv);
  return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, fromBase64Url(slot.wrappedDek)));
}

export async function wrapX25519Dek(recipient: ArrayBuffer, dek: Uint8Array<ArrayBuffer>): Promise<X25519Slot> {
  const ephemeral = await generateX25519KeyPair(false);
  const fingerprint = await recipientFingerprint(recipient);
  const key = await deriveWrappingKey(ephemeral.privateKey, recipient, fingerprint);
  const raw = await crypto.subtle.exportKey('raw', ephemeral.publicKey);
  return {
    type: 'x25519', ephemeralPublicKey: toBase64Url(new Uint8Array(raw)),
    recipientFingerprint: fingerprint, ...await wrapDek(key, dek),
  };
}

export async function unwrapX25519Dek(privateKey: CryptoKey, slot: X25519Slot) {
  const peer = fromBase64Url(slot.ephemeralPublicKey).buffer;
  return unwrapDek(await deriveWrappingKey(privateKey, peer, slot.recipientFingerprint), slot);
}
