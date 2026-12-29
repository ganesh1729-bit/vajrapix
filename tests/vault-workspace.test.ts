import { afterEach, expect, it, vi } from 'vitest';
import { useWorkspaceStore } from '../src/store/useWorkspaceStore';
import { readInitialTab } from '../src/store/workspaceBrowser';
import { htmlExportError, seal } from '../src/features/vault/seal';
import { unlockVault } from '../src/features/vault/unlock';
import { listenForLaunches } from '../src/features/vault/useFileLaunch';
import { derivePrfKey, imageEngine } from '../src/workers/workerClient';
import type { VaultInspectHeaderResult, VaultUnlockResult } from '../src/types/vault';

vi.mock('../src/workers/workerClient', () => ({
  derivePrfKey: vi.fn(), terminateImageWorker: vi.fn(),
  imageEngine: { unlockFromVj: vi.fn(), inspectVjHeader: vi.fn(), lockToVj: vi.fn() },
}));

const store = useWorkspaceStore.getState;
const info: VaultInspectHeaderResult = {
  magic: 'VJIM', version: 1, flags: 2, headerLength: 0, ciphertextOffset: 0, iv: new Uint8Array(12),
  header: { slots: [{ type: 'webauthn-prf', salt: 'salt', credentialId: 'id', wrapIv: '', wrappedDek: '' }] },
};

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(done => { resolve = done; });
  return { promise, resolve };
}

afterEach(() => {
  store().clearImage();
  vi.unstubAllGlobals();
});

it.each(['image/x-icon', 'image/svg+xml'])('blocks unsanitized HTML for %s before sealing', async mimeType => {
  useWorkspaceStore.setState({ mimeType, originalBuffer: new ArrayBuffer(1), dimensions: { width: 1, height: 1 } });
  await expect(seal('html', 'password', 'interactive', false, '', false)).rejects.toThrow(/Sanitize pixels.*PNG/);
  expect(imageEngine.lockToVj).not.toHaveBeenCalled();
  expect(htmlExportError('html', true, mimeType)).toBeNull();
  expect(htmlExportError('vj', false, mimeType)).toBeNull();
});

it('discards a late biometric response even after returning to Vault', async () => {
  useWorkspaceStore.setState({ vault: { bytes: new ArrayBuffer(8), info }, activeTab: 'vault' });
  const prompt = deferred<ArrayBuffer>();
  vi.mocked(derivePrfKey).mockReturnValueOnce(prompt.promise);
  const operation = unlockVault(0, '');
  expect(derivePrfKey).toHaveBeenCalledOnce();
  store().setActiveTab('convert');
  store().setActiveTab('vault');
  const bytes = new Uint8Array(32).fill(42);
  prompt.resolve(bytes.buffer);
  await operation;
  expect(bytes).toEqual(new Uint8Array(32));
  expect(imageEngine.unlockFromVj).not.toHaveBeenCalled();
  expect(store()).toMatchObject({ decrypted: false, isLoading: false, error: null });
});

it('discards decrypted bytes when the user switches tabs during worker execution', async () => {
  useWorkspaceStore.setState({ vault: { bytes: new ArrayBuffer(8), info }, activeTab: 'vault' });
  vi.mocked(derivePrfKey).mockResolvedValueOnce(new ArrayBuffer(32));
  const worker = deferred<VaultUnlockResult>();
  vi.mocked(imageEngine.unlockFromVj).mockReturnValueOnce(worker.promise);
  const operation = unlockVault(0, '');
  await vi.waitFor(() => expect(imageEngine.unlockFromVj).toHaveBeenCalledOnce());
  store().setActiveTab('inspector');
  const bytes = new Uint8Array([1, 2]);
  worker.resolve({ unlockedWith: 'webauthn-prf', payload: {
    imageBytes: bytes.buffer, originalFilename: 'secret.png', mimeType: 'image/png',
    width: 1, height: 1, createdAt: '', sanitized: true,
  } });
  await operation;
  expect(bytes).toEqual(new Uint8Array(2));
  expect(store()).toMatchObject({ activeTab: 'inspector', decrypted: false, originalBuffer: null, error: null });
});

it.each(['launch', 'selection'])('ignores a delayed launch after a newer %s', async source => {
  let launch!: (input: { files: { getFile(): Promise<File> }[] }) => Promise<void>;
  const dispose = listenForLaunches({ setConsumer(callback) { launch = callback; } });
  const slow = deferred<File>();
  const old = launch({ files: [{ getFile: () => slow.promise }] });
  vi.mocked(imageEngine.inspectVjHeader).mockResolvedValue(info);
  const file = new File(['new'], 'new.vj');
  if (source === 'launch') await launch({ files: [{ getFile: async () => file }] });
  else await store().loadImageFile(file);
  slow.resolve(new File(['old'], 'old.vj'));
  await old;
  expect(store().name).toBe('new.vj');
  expect(imageEngine.inspectVjHeader).toHaveBeenCalledOnce();
  dispose();
});

it('restores the vault tab on reload', () => {
  vi.stubGlobal('window', { location: { search: '?tab=vault' } });
  expect(readInitialTab()).toBe('vault');
});
