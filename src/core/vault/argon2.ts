import { argon2id } from 'hash-wasm';
import { VJ_DEK_BYTES, VJ_SALT_BYTES, type Argon2idParams } from '../../types/vault';

export const ARGON2_PRESETS = {
  interactive: { memorySize: 65536, iterations: 3, parallelism: 1, hashLength: VJ_DEK_BYTES },
  paranoid: { memorySize: 262144, iterations: 4, parallelism: 1, hashLength: VJ_DEK_BYTES },
} as const satisfies Record<string, Argon2idParams>;

export function validArgon2Params(value: unknown): value is Argon2idParams {
  if (!value || typeof value !== 'object') return false;
  const { memorySize, iterations, parallelism, hashLength } = value as Argon2idParams;
  return Number.isInteger(memorySize) && memorySize >= 19456 && memorySize <= 262144 &&
    Number.isInteger(iterations) && iterations >= 2 && iterations <= 6 &&
    Number.isInteger(parallelism) && parallelism >= 1 && parallelism <= 4 &&
    hashLength === VJ_DEK_BYTES;
}

export async function derivePassphraseKey(
  passphrase: string, salt: Uint8Array, params: Argon2idParams = ARGON2_PRESETS.interactive,
): Promise<CryptoKey> {
  if (!passphrase) throw new Error('Enter a nonempty passphrase.');
  if (salt.length !== VJ_SALT_BYTES || !validArgon2Params(params)) {
    throw new Error('Unsupported Argon2id settings or salt length.');
  }
  const password = new TextEncoder().encode(passphrase);
  let raw: Uint8Array<ArrayBuffer> | undefined;
  try {
    const { memorySize, iterations, parallelism, hashLength } = params;
    const bytes = await argon2id({
      password, salt, memorySize, iterations, parallelism, hashLength, outputType: 'binary',
    });
    try { raw = Uint8Array.from(bytes); } finally { bytes.fill(0); }
    return await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
  } catch (cause) {
    throw new Error('Argon2id failed. Check local WASM support and available memory.', { cause });
  } finally {
    password.fill(0);
    raw?.fill(0);
  }
}
