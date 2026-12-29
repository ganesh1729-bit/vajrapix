import { VJ_PRF_SALT_BYTES } from '../../types/vault';
import { fromBase64Url, toBase64Url } from './x25519';

function available() {
  return globalThis.isSecureContext && typeof PublicKeyCredential !== 'undefined' &&
    !!globalThis.navigator?.credentials;
}

export async function isPrfSupported(): Promise<boolean> {
  if (!available()) return false;
  try {
    const capabilities = await PublicKeyCredential.getClientCapabilities();
    return capabilities['extension:prf'] === true;
  } catch {
    return false;
  }
}

function requireWebAuthn() {
  if (!available()) throw new Error('Passkeys require a secure, supported browser. Try a passphrase.');
}

export async function derivePrfKey(credentialId: string, salt: string): Promise<ArrayBuffer> {
  requireWebAuthn();
  const first = fromBase64Url(salt);
  if (first.length !== VJ_PRF_SALT_BYTES) throw new Error('Invalid PRF salt.');
  const credential = await navigator.credentials.get({ publicKey: {
    challenge: crypto.getRandomValues(new Uint8Array(32)),
    allowCredentials: [{ type: 'public-key', id: fromBase64Url(credentialId) }],
    userVerification: 'required', extensions: { prf: { eval: { first } } },
  } });
  if (!(credential instanceof PublicKeyCredential) || credential.id !== credentialId) {
    throw new Error('The requested vault passkey was not selected.');
  }
  const result = credential.getClientExtensionResults().prf?.results?.first;
  if (!result || result.byteLength !== 32) throw new Error('This passkey cannot provide PRF. Try a passphrase.');
  if (result instanceof ArrayBuffer) return result;
  const bytes = new Uint8Array(result.buffer, result.byteOffset, result.byteLength);
  try {
    return bytes.slice().buffer;
  } finally {
    bytes.fill(0);
  }
}

export async function registerPasskeyForVault(name = 'Vajrapix Vault') {
  requireWebAuthn();
  const credential = await navigator.credentials.create({ publicKey: {
    challenge: crypto.getRandomValues(new Uint8Array(32)),
    rp: { name: 'Vajrapix' },
    user: { id: crypto.getRandomValues(new Uint8Array(32)), name, displayName: name },
    pubKeyCredParams: [-7, -257].map(alg => ({ type: 'public-key' as const, alg })),
    authenticatorSelection: { userVerification: 'required', residentKey: 'preferred' },
    extensions: { prf: {} },
  } });
  if (!(credential instanceof PublicKeyCredential) || !credential.getClientExtensionResults().prf?.enabled) {
    throw new Error('This authenticator does not support PRF. Try a passphrase.');
  }
  const credentialId = toBase64Url(new Uint8Array(credential.rawId));
  const salt = toBase64Url(crypto.getRandomValues(new Uint8Array(VJ_PRF_SALT_BYTES)));
  const prfOutput = await derivePrfKey(credentialId, salt);
  return { type: 'webauthn-prf' as const, credentialId, salt, prfOutput };
}
