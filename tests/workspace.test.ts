import { afterEach, expect, it, vi } from 'vitest';
import { useWorkspaceStore } from '../src/store/useWorkspaceStore';
import { imageEngine } from '../src/workers/workerClient';
import * as browser from '../src/store/workspaceBrowser';
import { createMockMetadata } from './fixtures/syntheticImages';
import { pixelStats } from '../src/workers/pixelStats';

const state = useWorkspaceStore.getState;
const pixels = {
  width: 2, height: 1,
  data: new Uint8ClampedArray([255, 10, 2, 255, 255, 11, 0, 100]),
};

afterEach(() => {
  state().clearImage();
  useWorkspaceStore.setState(useWorkspaceStore.getInitialState());
  vi.restoreAllMocks();
});

it('counts all three channels independently and flags transparency', () => {
  const stats = pixelStats(pixels);
  expect(stats.aspectRatio).toBe('2:1');
  expect(stats.hasAlpha).toBe(true);
  expect(stats.histogram.r[255]).toBe(2);
  expect(stats.histogram.g.slice(10, 12)).toEqual([1, 1]);
  expect(stats.histogram.b.slice(0, 3)).toEqual([1, 0, 1]);
});

it('discards a pending file read when the workspace is cleared', async () => {
  const file = new File(['example'], 'photo.png');
  const load = state().loadImageFile(file);
  state().clearImage();
  await load;
  expect(state().file).toBeNull();
  expect(state().previewUrl).toBeNull();
  expect(state().error).toBeNull();
});

it('shares pending decodes and rejects late pixels after clear', async () => {
  const decode = vi.spyOn(imageEngine, 'decodeImageToPixels').mockResolvedValue(pixels);
  useWorkspaceStore.setState({ originalBuffer: new ArrayBuffer(4) });
  const pending = [state().ensureRawPixels(), state().ensureRawPixels()];
  expect(decode).toHaveBeenCalledTimes(1);
  state().clearImage();
  expect(await Promise.all(pending)).toEqual([null, null]);
  expect(state().rawPixels).toBeNull();
});

it('revokes derived URLs on replacement and tool switches', () => {
  const revoke = vi.spyOn(URL, 'revokeObjectURL');
  state().setProcessedOutput(new Blob(), { label: 'A' });
  const first = state().processedUrl;
  state().setProcessedOutput(new Blob(), { label: 'B' });
  const second = state().processedUrl;
  state().setActiveTab('forensics');
  expect(revoke).toHaveBeenCalledWith(first);
  expect(revoke).toHaveBeenCalledWith(second);
  expect(state().processedMeta).toBeNull();
});

function session() {
  vi.spyOn(browser, 'readImageDimensionsFromUrl').mockResolvedValue({ width: 20, height: 40 });
  const inspect = vi.spyOn(imageEngine, 'inspectImage').mockImplementation(async (_, filename = '') => ({
    filename, sha256: '', metadata: createMockMetadata(), optical: {
      focalLengthMm: null, focalLength35mm: null, digitalZoomRatio: null, lensModel: null,
      aperture: null, exposureTime: null, iso: null, estimatedCropFactor: null,
      hasEmbeddedDepthMap: false, depthMapSource: 'none', notes: [],
    },
    risk: { level: 'safe', score: 0, findings: [], summary: '' },
    evidence: { aiMarkers: [], filenameLeaks: [], anatomy: [] },
  }));
  const revoke = vi.spyOn(URL, 'revokeObjectURL');
  const load = (name: string) => state().loadImageFile(new File([name], name, { type: 'image/jpeg' }));
  return { inspect, revoke, load };
}

it('moves URL ownership on selection, re-inspects and revokes removed and cleared cards once', async () => {
  const { load, inspect, revoke } = session();
  await load('a');
  const a = state().previewUrl!;
  expect(inspect).toHaveBeenCalledWith(state().originalBuffer, 'a', false);
  expect(state().inspectResult?.dimensions).toEqual({ width: 20, height: 40 });
  expect(state().history).toHaveLength(0);
  await load('b');
  const b = state().previewUrl!;
  await load('c');
  const c = state().previewUrl!;
  expect(state().history.map(x => x.name)).toEqual(['b', 'a']);
  await state().selectImage(a);
  expect(state().history.map(x => x.name)).toEqual(['c', 'b']);
  expect(state().inspectResult?.filename).toBe('a');
  expect(state().file?.name).toBe('a');
  expect(inspect).toHaveBeenCalledTimes(4);
  expect(revoke).not.toHaveBeenCalled();
  state().removeImage(b);
  state().removeImage(b);
  expect(revoke.mock.calls).toEqual([[b]]);
  state().clearImage();
  expect(revoke.mock.calls).toEqual([[b], [a], [c]]);
  expect(state().history).toEqual([]);
});

it('limits recent images to ten and rejects stale selection results', async () => {
  const { load, revoke } = session();
  await load('0');
  const oldest = state().previewUrl;
  for (let i = 1; i <= 10; i++) await load(String(i));
  expect(state().history).toHaveLength(9);
  expect(revoke).toHaveBeenCalledWith(oldest);
  const [a, b] = state().history;
  await Promise.all([state().selectImage(a!.previewUrl), state().selectImage(b!.previewUrl)]);
  expect(state().inspectResult?.filename).toBe(b!.name);
  expect(state().history).toHaveLength(9);
  expect(state().history.some(item => item.previewUrl === a!.previewUrl)).toBe(true);
});

it('recovers the last working image on inspection failure and excludes decrypted originals', async () => {
  const { load, inspect, revoke } = session();
  await state().loadImageBuffer(new ArrayBuffer(1), 'private', 'image/png', true);
  const secret = state().previewUrl;
  await load('valid');
  expect(revoke).toHaveBeenCalledWith(secret);
  expect(state().history).toHaveLength(0);
  inspect.mockRejectedValueOnce(new Error('corrupt'));
  await load('broken');
  expect(state().name).toBe('valid');
  expect(state().error).toContain('corrupt');
});

it('cycles in both directions, wraps and removes the current layer exactly once', async () => {
  const { load, revoke } = session();
  for (const name of ['a', 'b', 'c']) await load(name);
  for (const [step, name, index] of [[1,'b',1], [1,'a',2], [1,'c',0], [-1,'a',2]] as const) {
    await state().cycleLayer(step);
    expect(state().name).toBe(name);
    expect(state().layerIndex).toBe(index);
  }
  const removed = state().previewUrl;
  await state().removeCurrentLayer();
  expect(state().name).toBe('c');
  expect(state().history.map(item => item.name)).toEqual(['b']);
  expect(revoke.mock.calls).toEqual([[removed]]);
  await state().removeCurrentLayer();
  expect(state().history).toHaveLength(0);
  expect(state().name).toBe('b');
});
