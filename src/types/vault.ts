import type { ImageDimensions } from './image';

// ASCII magic | u8 version | u8 flags | u16 BE header length | UTF-8 JSON
// | payload IV | ciphertext | GCM tag. Authenticate prefix + JSON as AAD.
export const VJ_MAGIC = 'VJIM';
export const VJ_SIGNATURE = new DataView(new TextEncoder().encode(VJ_MAGIC).buffer).getUint32(0);
export const HTML_IMAGE_TYPES: readonly string[] = [
  'image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/avif', 'image/bmp',
];
export const VJ_VERSION = 1;
export const VJ_PREFIX_BYTES = 8;
export const VJ_MAX_HEADER_BYTES = 0xffff;
export const VJ_SALT_BYTES = 16;
export const VJ_PRF_SALT_BYTES = 32;
export const VJ_IV_BYTES = 12;
export const VJ_TAG_BYTES = 16;
export const VJ_DEK_BYTES = 32;
export const VJ_FLAGS = {
  passphrase: 1,
  'webauthn-prf': 2,
  x25519: 4,
} as const;

export interface Argon2idParams {
  /** Memory in KiB, matching hash-wasm. */
  memorySize: number;
  iterations: number;
  parallelism: number;
  hashLength: typeof VJ_DEK_BYTES;
}

// All binary fields in header JSON use unpadded base64url.
type Base64Url = string;

interface WrappedKey {
  /** Fresh AES-256-GCM IV for this wrap, independent of the payload IV. */
  wrapIv: Base64Url;
  /** Encrypted data encryption key followed by its GCM tag. */
  wrappedDek: Base64Url;
}

export interface PassphraseSlot extends WrappedKey {
  type: 'passphrase';
  kdf: 'argon2id';
  params: Argon2idParams;
  salt: Base64Url;
}

export interface WebAuthnPrfSlot extends WrappedKey {
  type: 'webauthn-prf';
  credentialId: Base64Url;
  salt: Base64Url;
}

export interface X25519Slot extends WrappedKey {
  type: 'x25519';
  ephemeralPublicKey: Base64Url;
  /** SHA-256 of the raw recipient public key. */
  recipientFingerprint: Base64Url;
}

export type VaultKeySlot = PassphraseSlot | WebAuthnPrfSlot | X25519Slot;

export interface VaultHeader {
  slots: readonly [VaultKeySlot, ...VaultKeySlot[]];
}

/** Parsed but unauthenticated until the payload is successfully opened. */
export interface VaultInspectHeaderResult {
  magic: typeof VJ_MAGIC;
  version: typeof VJ_VERSION;
  /** Bitwise OR of VJ_FLAGS for all slots. */
  flags: number;
  headerLength: number;
  header: VaultHeader;
  iv: Uint8Array;
  ciphertextOffset: number;
}

// Inside encryption: u32 BE JSON byte length | UTF-8 metadata JSON | raw image.
export interface VaultImageMetadata extends ImageDimensions {
  originalFilename: string;
  mimeType: string;
  /** ISO 8601 UTC timestamp. */
  createdAt: string;
  sanitized: boolean;
}

export interface VaultPayload extends VaultImageMetadata {
  imageBytes: ArrayBuffer;
}

export type PrfOutput = ArrayBuffer | Uint8Array<ArrayBuffer>;

/** WebAuthn ceremony runs on the main thread. Never serialize the PRF output. */
export type VaultLockKey =
  | { type: 'passphrase'; passphrase: string; params: Argon2idParams }
  | { type: 'webauthn-prf'; credentialId: Base64Url; salt: Base64Url; prfOutput: PrfOutput }
  | { type: 'x25519'; recipientPublicKey: ArrayBuffer };

export interface VaultLockOptions {
  payload: VaultPayload;
  keys: readonly [VaultLockKey, ...VaultLockKey[]];
}

export interface VaultLockResult {
  vaultBytes: ArrayBuffer;
  header: VaultHeader;
}

export type VaultUnlockKey =
  | { type: 'passphrase'; passphrase: string }
  | { type: 'webauthn-prf'; credentialId: Base64Url; prfOutput: PrfOutput }
  | { type: 'x25519'; recipientFingerprint: Base64Url; privateKey: CryptoKey };

export interface VaultUnlockOptions {
  vaultBytes: ArrayBuffer;
  key: VaultUnlockKey;
}

export interface VaultUnlockResult {
  payload: VaultPayload;
  unlockedWith: VaultKeySlot['type'];
}

export interface PolyglotPngOptions {
  /** Append the complete container immediately after the PNG IEND chunk. */
  vaultBytes: ArrayBuffer;
  cover:
    | { type: 'decoy'; imageBytes: ArrayBuffer }
    | { type: 'auto-blur'; imageBytes: ArrayBuffer; radiusPx?: number };
}

/** Standalone offline HTML embeds the container and all decryptor dependencies. */
export interface HtmlVaultOptions {
  vaultBytes: ArrayBuffer;
  title?: string;
}

// PDFKit 0.21 silently falls back to revision 2 for '1.7ext8'.
// Use font: null for image-only browser exports and verify /AESV3 in the output.
export const PDF_AES256_VERSION = '1.7ext3';

export interface EncryptedPdfOptions {
  imageBytes: ArrayBuffer;
  mimeType: 'image/png' | 'image/jpeg';
  userPassword: string;
  ownerPassword: string;
  pageFit: 'contain' | 'cover' | 'actual-size';
}
