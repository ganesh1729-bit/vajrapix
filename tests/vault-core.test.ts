import { describe, expect, it, vi } from 'vitest';
import {
  ARGON2_PRESETS, derivePassphraseKey, derivePrfKey, exportX25519KeyPair, generateX25519KeyPair,
  importX25519KeyPair, inspectVjHeader, InvalidVjFormatError, isPrfSupported, isX25519Supported,
  lockToVj, recipientFingerprint, registerPasskeyForVault, TamperedPayloadError,
  unlockFromVj, WrongCredentialsError,
} from '../src/core/vault';
import { VJ_FLAGS, VJ_MAGIC, type VaultPayload } from '../src/types/vault';

const payload: VaultPayload = {
  originalFilename: '秘密 🏔.png', mimeType: 'image/png', width: 12, height: 34,
  createdAt: '2026-01-01T00:00:00.000Z', sanitized: true,
  imageBytes: new Uint8Array([137, 80, 78, 71, 0, 255, 1]).buffer,
};
const password = {
  type: 'passphrase', passphrase: 'correct 🐴', params: ARGON2_PRESETS.interactive,
} as const;
const prf = {
  type: 'webauthn-prf', credentialId: 'AAAA', salt: 'A'.repeat(43),
  prfOutput: crypto.getRandomValues(new Uint8Array(32)).buffer,
} as const;

function flip(buffer: ArrayBuffer, offset: number) {
  const bytes = new Uint8Array(buffer.slice(0));
  bytes[offset] = bytes[offset]! ^ 1;
  return bytes.buffer;
}

describe('VJIM', () => {
  it('round trips a password and hides the metadata and key material', async () => {
    const { vaultBytes, header } = await lockToVj({ payload, keys: [password] });
    expect([...new Uint8Array(vaultBytes, 0, 5)]).toEqual([0x56, 0x4a, 0x49, 0x4d, 1]);
    expect(inspectVjHeader(vaultBytes)).toMatchObject({ magic: VJ_MAGIC, flags: 1, header });
    const text = new TextDecoder().decode(vaultBytes);
    expect(text).not.toContain(payload.originalFilename);
    expect(text).not.toContain(password.passphrase);
    expect(await unlockFromVj({ vaultBytes, key: password })).toEqual({ payload, unlockedWith: 'passphrase' });
    await expect(unlockFromVj({ vaultBytes, key: { type: 'passphrase', passphrase: 'wrong' } }))
      .rejects.toBeInstanceOf(WrongCredentialsError);
  });

  it('opens one payload through either slot and authenticates even an unused slot', async () => {
    const { vaultBytes, header } = await lockToVj({ payload, keys: [password, structuredClone(prf)] });
    expect(inspectVjHeader(vaultBytes).flags).toBe(VJ_FLAGS.passphrase | VJ_FLAGS['webauthn-prf']);
    expect(JSON.stringify(header)).not.toContain('prfOutput');
    for (const key of [structuredClone(prf), password]) expect((await unlockFromVj({ vaultBytes, key })).payload).toEqual(payload);
    const offset = new TextDecoder().decode(vaultBytes).indexOf('"credentialId":"AAAA"') + '"credentialId":"'.length;
    const edited = vaultBytes.slice(0);
    new Uint8Array(edited)[offset] = 67; // A -> C, valid base64url, one bit changed
    expect(inspectVjHeader(edited).header.slots[1]).toMatchObject({ credentialId: 'CAAA' });
    await expect(unlockFromVj({ vaultBytes: edited, key: password })).rejects.toBeInstanceOf(TamperedPayloadError);
    await expect(unlockFromVj({ vaultBytes, key: { ...prf, prfOutput: new ArrayBuffer(32) } }))
      .rejects.toBeInstanceOf(WrongCredentialsError);
  });

  it('rejects malformed framing and unauthenticated resource exhaustion before KDF execution', async () => {
    const { vaultBytes } = await lockToVj({ payload, keys: [password] });
    const edited = vaultBytes.slice(0);
    const offset = new TextDecoder().decode(edited).indexOf('"iterations":3');
    expect(offset).toBeGreaterThan(0);
    new Uint8Array(edited).set(new TextEncoder().encode('"iterations":9'), offset);
    for (const bytes of [flip(vaultBytes, 0), flip(vaultBytes, 4), flip(vaultBytes, 5),
      vaultBytes.slice(0, 7), vaultBytes.slice(0, 32), edited]) {
      await expect(unlockFromVj({ vaultBytes: bytes, key: password })).rejects.toBeInstanceOf(InvalidVjFormatError);
    }
    await expect(derivePassphraseKey('test', new Uint8Array(16), { ...password.params, memorySize: 999999 }))
      .rejects.toThrow('Unsupported');
  });

  it('wipes worker PRF copies on lock, unlock, import failure and invalid headers', async () => {
    const lock = structuredClone(prf);
    const { vaultBytes } = await lockToVj({ payload, keys: [lock] });
    expect(lock.prfOutput).toEqual(new ArrayBuffer(32));
    const key = { ...prf, prfOutput: new Uint8Array(prf.prfOutput.slice(0)) };
    expect((await unlockFromVj({ vaultBytes, key })).payload).toEqual(payload);
    expect(key.prfOutput).toEqual(new Uint8Array(32));
    const invalid = structuredClone(prf);
    await expect(unlockFromVj({ vaultBytes: new ArrayBuffer(0), key: invalid })).rejects.toThrow();
    expect(invalid.prfOutput).toEqual(new ArrayBuffer(32));
    const failed = structuredClone(prf);
    const spy = vi.spyOn(crypto.subtle, 'importKey').mockRejectedValueOnce(new Error('import failed'));
    try {
      await expect(lockToVj({ payload, keys: [failed] })).rejects.toThrow('import failed');
      expect(failed.prfOutput).toEqual(new ArrayBuffer(32));
    } finally {
      spy.mockRestore();
    }
  });

  it('uses fresh IVs and detects changes to IV, ciphertext, and tag', async () => {
    const { vaultBytes, header } = await lockToVj({ payload, keys: [structuredClone(prf)] });
    const second = await lockToVj({ payload, keys: [structuredClone(prf)] });
    const { iv, ciphertextOffset } = inspectVjHeader(vaultBytes);
    expect(iv).not.toEqual(inspectVjHeader(second.vaultBytes).iv);
    expect(header.slots[0].wrapIv).not.toEqual(second.header.slots[0].wrapIv);
    for (const index of [ciphertextOffset - 1, ciphertextOffset, vaultBytes.byteLength - 1]) {
      await expect(unlockFromVj({ vaultBytes: flip(vaultBytes, index), key: structuredClone(prf) }))
        .rejects.toBeInstanceOf(TamperedPayloadError);
    }
  });

  it('round trips an exported recipient keypair and rejects a different private key', async () => {
    if (!await isX25519Supported()) {
      await expect(generateX25519KeyPair()).rejects.toThrow('unavailable');
      return;
    }
    const exported = await exportX25519KeyPair(await generateX25519KeyPair());
    const pair = await importX25519KeyPair(exported);
    expect(new Uint8Array(exported.privateKey).every(byte => byte === 0)).toBe(true);
    const fingerprint = await recipientFingerprint(exported.publicKey);
    const { vaultBytes } = await lockToVj({
      payload, keys: [{ type: 'x25519', recipientPublicKey: exported.publicKey }],
    });
    expect(inspectVjHeader(vaultBytes).header.slots[0]).toMatchObject({ recipientFingerprint: fingerprint });
    const key = { type: 'x25519', privateKey: pair.privateKey, recipientFingerprint: fingerprint } as const;
    expect(await unlockFromVj({ vaultBytes, key })).toEqual({ payload, unlockedWith: 'x25519' });
    const wrong = await generateX25519KeyPair();
    await expect(unlockFromVj({ vaultBytes, key: { ...key, privateKey: wrong.privateKey } }))
      .rejects.toBeInstanceOf(WrongCredentialsError);
  });

  it('reports unavailable X25519 without choosing another algorithm', async () => {
    const generate = vi.spyOn(crypto.subtle, 'generateKey').mockRejectedValue(new Error('Unsupported'));
    try {
      expect(await isX25519Supported()).toBe(false);
      await expect(generateX25519KeyPair()).rejects.toThrow('X25519 is unavailable');
    } finally {
      generate.mockRestore();
    }
  });

  it('does not prompt or silently downgrade when WebAuthn is unavailable', async () => {
    expect(await isPrfSupported()).toBe(false);
    await expect(registerPasskeyForVault()).rejects.toThrow('secure');
    await expect(derivePrfKey(prf.credentialId, prf.salt)).rejects.toThrow('secure');
  });

  it('requires user verification and binds the PRF request to the registered credential', async () => {
    class Credential {
      static async getClientCapabilities() { return { 'extension:prf': true }; }
      rawId = new ArrayBuffer(3);
      id = prf.credentialId;
      getClientExtensionResults() { return { prf: { enabled: true, results: { first: prf.prfOutput } } }; }
    }
    const get = vi.fn(async () => new Credential());
    try {
      vi.stubGlobal('isSecureContext', true);
      vi.stubGlobal('PublicKeyCredential', Credential);
      vi.stubGlobal('navigator', { credentials: { create: async () => new Credential(), get } });
      expect(await isPrfSupported()).toBe(true);
      const result = await registerPasskeyForVault();
      expect(result.prfOutput).toEqual(prf.prfOutput);
      expect(get).toHaveBeenCalledWith({ publicKey: expect.objectContaining({
        userVerification: 'required', allowCredentials: [{ type: 'public-key', id: new Uint8Array(3) }],
      }) });
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
