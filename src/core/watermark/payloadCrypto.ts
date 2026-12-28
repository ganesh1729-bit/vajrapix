const CRYPTO_VERSION = 0x01;
const SALT_BYTES = 16;
const IV_BYTES = 12;
const PBKDF2_ITERATIONS = 210_000;

export class InvalidPassphraseError extends Error {
  constructor(message = 'Incorrect passphrase or corrupted encrypted payload.') {
    super(message);
    this.name = 'InvalidPassphraseError';
  }
}

async function deriveAesKey(
  passphrase: string,
  salt: Uint8Array<ArrayBuffer>,
  usage: 'encrypt' | 'decrypt'
): Promise<CryptoKey> {
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey']
  );

  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    [usage]
  );
}

/**
 * Encrypts arbitrary payload bytes using PBKDF2-SHA256 + AES-256-GCM.
 * Binary format: [1B version][16B salt][12B IV][ciphertext + 16B GCM auth tag]
 */
export async function encryptPayload(
  plaintext: Uint8Array,
  passphrase: string
): Promise<Uint8Array> {
  if (!passphrase) {
    throw new Error('Passphrase cannot be empty.');
  }

  const salt = new Uint8Array(new ArrayBuffer(SALT_BYTES));
  const iv = new Uint8Array(new ArrayBuffer(IV_BYTES));
  crypto.getRandomValues(salt);
  crypto.getRandomValues(iv);

  const key = await deriveAesKey(passphrase, salt, 'encrypt');
  const plainCopy = new Uint8Array(new ArrayBuffer(plaintext.byteLength));
  plainCopy.set(plaintext);

  const cipherBuf = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    plainCopy
  );
  const cipherBytes = new Uint8Array(cipherBuf);

  const out = new Uint8Array(1 + SALT_BYTES + IV_BYTES + cipherBytes.byteLength);
  out[0] = CRYPTO_VERSION;
  out.set(salt, 1);
  out.set(iv, 1 + SALT_BYTES);
  out.set(cipherBytes, 1 + SALT_BYTES + IV_BYTES);
  return out;
}

/**
 * Decrypts a payload produced by `encryptPayload()`.
 * Throws `InvalidPassphraseError` if authentication fails.
 */
export async function decryptPayload(
  envelope: Uint8Array,
  passphrase: string
): Promise<Uint8Array> {
  const minBytes = 1 + SALT_BYTES + IV_BYTES + 16;
  if (envelope.byteLength < minBytes || envelope[0] !== CRYPTO_VERSION) {
    throw new InvalidPassphraseError('Unsupported or truncated encrypted envelope.');
  }

  const salt = new Uint8Array(new ArrayBuffer(SALT_BYTES));
  salt.set(envelope.subarray(1, 1 + SALT_BYTES));

  const iv = new Uint8Array(new ArrayBuffer(IV_BYTES));
  iv.set(envelope.subarray(1 + SALT_BYTES, 1 + SALT_BYTES + IV_BYTES));

  const cipherSlice = envelope.subarray(1 + SALT_BYTES + IV_BYTES);
  const cipherCopy = new Uint8Array(new ArrayBuffer(cipherSlice.byteLength));
  cipherCopy.set(cipherSlice);

  const key = await deriveAesKey(passphrase, salt, 'decrypt');

  try {
    const plainBuf = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv },
      key,
      cipherCopy
    );
    return new Uint8Array(plainBuf);
  } catch {
    throw new InvalidPassphraseError();
  }
}
