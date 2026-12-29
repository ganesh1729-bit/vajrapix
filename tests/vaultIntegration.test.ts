import { expect, it, vi } from 'vitest';
import { vaultApi } from '../src/workers/vaultApi';
import { ARGON2_PRESETS } from '../src/core/vault/argon2';
import { createPolyglotPng } from '../src/core/vault/polyglotPng';
import { useWorkspaceStore } from '../src/store/useWorkspaceStore';

vi.mock('../src/workers/workerClient', async () => ({
  imageEngine: (await import('../src/workers/vaultApi')).vaultApi,
  terminateImageWorker: vi.fn(),
}));

it('routes native and renamed PNG vaults before preview and opens both slots', async () => {
  const png = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='), c => c.charCodeAt(0));
  const keys = await vaultApi.generateKeys();
  const passphrase = 'test only';
  const { vaultBytes } = await vaultApi.lockToVj({
    payload: { originalFilename: 'pixel.png', mimeType: 'image/png', width: 1, height: 1,
      imageBytes: png.buffer, createdAt: new Date().toISOString(), sanitized: true },
    keys: [{ type: 'passphrase', passphrase, params: ARGON2_PRESETS.interactive },
      { type: 'x25519', recipientPublicKey: vaultApi.recipientBytes(keys.publicKey) }],
  });
  const carrier = createPolyglotPng(png, new Uint8Array(vaultBytes));
  const store = useWorkspaceStore.getState;
  for (const file of [new File([vaultBytes], 'locked.vj'), new File([carrier.slice()], 'cover.png')]) {
    store().setActiveTab('inspector');
    await store().loadImageFile(file);
    expect(store().activeTab).toBe('vault');
    expect(store().previewUrl).toBeNull();
    expect(store().vault?.bytes).toEqual(vaultBytes);
    const bytes = store().vault!.bytes;
    await expect(vaultApi.unlockFromVj({ vaultBytes: bytes, key: {
      type: 'passphrase', passphrase: 'wrong',
    } })).rejects.toMatchObject({ name: 'WrongCredentialsError' });
    const result = await vaultApi.unlockFromVj({ vaultBytes: bytes, key: { type: 'passphrase', passphrase } });
    expect(result.payload.imageBytes).toEqual(png.buffer);
  }
  const slot = store().vault?.info.header.slots.find(s => s.type === 'x25519');
  if (!slot) throw new Error('Missing X25519 slot');
  const result = await vaultApi.unlockFromVj({ vaultBytes, key: { type: 'x25519',
    recipientFingerprint: slot.recipientFingerprint, privateKey: await vaultApi.privateKey(keys.privateKey) } });
  expect(result.payload.imageBytes).toEqual(png.buffer);
  store().clearImage();
}, 20000);
