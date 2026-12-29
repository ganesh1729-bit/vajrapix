import {
  VJ_MAGIC, VJ_VERSION, VJ_FLAGS, VJ_PREFIX_BYTES, VJ_MAX_HEADER_BYTES, VJ_IV_BYTES,
  VJ_TAG_BYTES, VJ_DEK_BYTES, VJ_SALT_BYTES, VJ_PRF_SALT_BYTES,
  type PrfOutput, type VaultHeader, type VaultInspectHeaderResult, type VaultKeySlot, type VaultLockKey,
  type VaultLockOptions, type VaultLockResult, type VaultUnlockKey, type VaultUnlockOptions,
  type VaultUnlockResult, type VaultImageMetadata, type VaultPayload,
} from '../../types/vault';
import { derivePassphraseKey, validArgon2Params } from './argon2';
import { fromBase64Url, toBase64Url, wrapDek, unwrapDek, wrapX25519Dek, unwrapX25519Dek } from './x25519';

export class InvalidVjFormatError extends Error {
  override name = 'InvalidVjFormatError';
  constructor() { super('Invalid, truncated or unsupported VJ container.'); }
}
export class WrongCredentialsError extends Error {
  override name = 'WrongCredentialsError';
  constructor() { super('No matching slot could be opened. Check your credentials or key slot integrity.'); }
}
export class TamperedPayloadError extends Error {
  override name = 'TamperedPayloadError';
  constructor() { super('Vault authentication failed. The header or encrypted image has changed.'); }
}

const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true });
const random = (size: number) => crypto.getRandomValues(new Uint8Array(size));

function check(condition: unknown): asserts condition {
  if (!condition) throw new InvalidVjFormatError();
}

function field(value: unknown, size?: number) {
  check(typeof value === 'string');
  const bytes = fromBase64Url(value);
  check(size === undefined ? bytes.length <= 1023 : bytes.length === size);
  return bytes;
}

function flagsFor(header: VaultHeader) {
  check(Array.isArray(header.slots as unknown) && header.slots.length > 0);
  let flags = 0;
  let passwordWork = 0;
  for (const slot of header.slots) {
    field(slot.wrapIv, VJ_IV_BYTES);
    field(slot.wrappedDek, VJ_DEK_BYTES + VJ_TAG_BYTES);
    switch (slot.type) {
      case 'passphrase':
        check(slot.kdf === 'argon2id' && validArgon2Params(slot.params));
        field(slot.salt, VJ_SALT_BYTES);
        // Bound aggregate unauthenticated work even for repeated password slots.
        passwordWork += slot.params.memorySize * slot.params.iterations;
        check(passwordWork <= 2 * 262144 * 6);
        break;
      case 'webauthn-prf':
        field(slot.credentialId);
        field(slot.salt, VJ_PRF_SALT_BYTES);
        break;
      case 'x25519':
        field(slot.ephemeralPublicKey, 32);
        field(slot.recipientFingerprint, 32);
        break;
      default: throw new InvalidVjFormatError();
    }
    flags |= VJ_FLAGS[slot.type];
  }
  return flags;
}

export function inspectVjHeader(bytes: ArrayBuffer | Uint8Array): VaultInspectHeaderResult {
  const data = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  try {
    check(data.length >= VJ_PREFIX_BYTES && decoder.decode(data.subarray(0, 4)) === VJ_MAGIC);
    check(data[4] === VJ_VERSION);
    const headerLength = new DataView(data.buffer, data.byteOffset, data.length).getUint16(6);
    const end = VJ_PREFIX_BYTES + headerLength;
    const ciphertextOffset = end + VJ_IV_BYTES;
    check(data.length >= ciphertextOffset + VJ_TAG_BYTES + 4);
    const header: VaultHeader = JSON.parse(decoder.decode(data.subarray(VJ_PREFIX_BYTES, end)));
    const flags = flagsFor(header);
    check(flags === data[5]);
    return {
      magic: VJ_MAGIC, version: VJ_VERSION, flags, headerLength, header,
      iv: Uint8Array.from(data.subarray(end, ciphertextOffset)), ciphertextOffset,
    };
  } catch {
    throw new InvalidVjFormatError();
  }
}

function aes(raw: ArrayBuffer | Uint8Array<ArrayBuffer>) {
  check(raw.byteLength === VJ_DEK_BYTES);
  return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
}

// Comlink gives the worker its own copy. Consume it even if import fails.
function wipeBytes(raw: PrfOutput) {
  (raw instanceof Uint8Array ? raw : new Uint8Array(raw)).fill(0);
}

function wipePrf(key: VaultLockKey | VaultUnlockKey) {
  if (key.type === 'webauthn-prf') wipeBytes(key.prfOutput);
}

async function importPrf(raw: PrfOutput) {
  try {
    return await aes(raw);
  } finally {
    wipeBytes(raw);
  }
}

async function makeSlot(key: VaultLockKey, dek: Uint8Array<ArrayBuffer>): Promise<VaultKeySlot> {
  if (key.type === 'x25519') return wrapX25519Dek(key.recipientPublicKey, dek);
  if (key.type === 'webauthn-prf') {
    const { type, credentialId, salt } = key;
    return { type, credentialId, salt, ...await wrapDek(await importPrf(key.prfOutput), dek) };
  }
  const salt = random(VJ_SALT_BYTES);
  const { memorySize, iterations, parallelism, hashLength } = key.params;
  const params = { memorySize, iterations, parallelism, hashLength };
  const kek = await derivePassphraseKey(key.passphrase, salt, params);
  return { type: 'passphrase', kdf: 'argon2id', params, salt: toBase64Url(salt), ...await wrapDek(kek, dek) };
}

async function recoverKey(header: VaultHeader, key: VaultUnlockKey) {
  let prfKey: CryptoKey | undefined;
  for (const slot of header.slots) {
    let raw: Uint8Array<ArrayBuffer> | undefined;
    try {
      if (slot.type === 'passphrase' && key.type === slot.type && key.passphrase) {
        raw = await unwrapDek(await derivePassphraseKey(key.passphrase, fromBase64Url(slot.salt), slot.params), slot);
      } else if (slot.type === 'webauthn-prf' && key.type === slot.type &&
        slot.credentialId === key.credentialId && key.prfOutput.byteLength === VJ_DEK_BYTES) {
        prfKey ??= await importPrf(key.prfOutput);
        raw = await unwrapDek(prfKey, slot);
      } else if (slot.type === 'x25519' && key.type === slot.type &&
        slot.recipientFingerprint === key.recipientFingerprint) {
        raw = await unwrapX25519Dek(key.privateKey, slot);
      }
      if (raw) return await aes(raw.buffer);
    } catch (error) {
      // A damaged wrap and an incorrect credential are indistinguishable here.
      if (!(error instanceof Error && error.name === 'OperationError')) throw error;
    } finally {
      raw?.fill(0);
    }
  }
  throw new WrongCredentialsError();
}

function metadata(value: VaultImageMetadata): VaultImageMetadata {
  check(value && typeof value === 'object');
  const { originalFilename, mimeType, width, height, createdAt, sanitized } = value;
  check(typeof originalFilename === 'string' && typeof mimeType === 'string' &&
    Number.isSafeInteger(width) && width > 0 && Number.isSafeInteger(height) && height > 0 &&
    typeof createdAt === 'string' && Number.isFinite(Date.parse(createdAt)) && typeof sanitized === 'boolean');
  return { originalFilename, mimeType, width, height, createdAt, sanitized };
}

function encodePayload(payload: VaultPayload) {
  const json = encoder.encode(JSON.stringify(metadata(payload)));
  const bytes = new Uint8Array(4 + json.length + payload.imageBytes.byteLength);
  new DataView(bytes.buffer).setUint32(0, json.length);
  bytes.set(json, 4);
  bytes.set(new Uint8Array(payload.imageBytes), 4 + json.length);
  json.fill(0);
  return bytes;
}

function decodePayload(bytes: ArrayBuffer): VaultPayload {
  try {
    const length = new DataView(bytes).getUint32(0);
    check(length <= bytes.byteLength - 4);
    const info = metadata(JSON.parse(decoder.decode(new Uint8Array(bytes, 4, length))));
    return { ...info, imageBytes: bytes.slice(4 + length) };
  } catch {
    throw new InvalidVjFormatError();
  } finally {
    new Uint8Array(bytes).fill(0);
  }
}

export async function lockToVj({ payload, keys }: VaultLockOptions): Promise<VaultLockResult> {
  check(keys.length > 0);
  const raw = new Uint8Array(VJ_DEK_BYTES);
  try {
    crypto.getRandomValues(raw);
    const slots: [VaultKeySlot, ...VaultKeySlot[]] = [await makeSlot(keys[0], raw)];
    for (const key of keys.slice(1)) slots.push(await makeSlot(key, raw));
    const header = { slots };
    const flags = flagsFor(header);
    const json = encoder.encode(JSON.stringify(header));
    check(json.length <= VJ_MAX_HEADER_BYTES);
    const aad = new Uint8Array(VJ_PREFIX_BYTES + json.length);
    aad.set(encoder.encode(VJ_MAGIC));
    aad.set([VJ_VERSION, flags], 4);
    new DataView(aad.buffer).setUint16(6, json.length);
    aad.set(json, VJ_PREFIX_BYTES);
    const iv = random(VJ_IV_BYTES);
    const dek = await aes(raw.buffer);
    const plaintext = encodePayload(payload);
    try {
      const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: aad }, dek, plaintext);
      const result = new Uint8Array(aad.length + iv.length + ciphertext.byteLength);
      result.set(aad);
      result.set(iv, aad.length);
      result.set(new Uint8Array(ciphertext), aad.length + iv.length);
      return { vaultBytes: result.buffer, header };
    } finally {
      plaintext.fill(0);
    }
  } finally {
    raw.fill(0);
    keys.forEach(wipePrf); // A preceding slot may have failed before import.
  }
}

export async function unlockFromVj({ vaultBytes, key }: VaultUnlockOptions): Promise<VaultUnlockResult> {
  let info: VaultInspectHeaderResult;
  let dek: CryptoKey;
  try {
    info = inspectVjHeader(vaultBytes);
    dek = await recoverKey(info.header, key);
  } finally {
    wipePrf(key); // Also covers malformed headers and missing slots.
  }
  const { ciphertextOffset, iv } = info;
  // Authenticate the exact on-disk JSON, including whitespace and key order.
  const additionalData = vaultBytes.slice(0, ciphertextOffset - VJ_IV_BYTES);
  let plaintext: ArrayBuffer;
  try {
    plaintext = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: Uint8Array.from(iv), additionalData }, dek, new Uint8Array(vaultBytes, ciphertextOffset),
    );
  } catch (error) {
    if (error instanceof Error && error.name === 'OperationError') throw new TamperedPayloadError();
    throw error;
  }
  return { payload: decodePayload(plaintext), unlockedWith: key.type };
}
