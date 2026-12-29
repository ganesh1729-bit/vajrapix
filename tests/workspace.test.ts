import { afterEach, expect, it, vi } from 'vitest';
import { useWorkspaceStore } from '../src/store/useWorkspaceStore';
import { imageEngine } from '../src/workers/workerClient';
import { pixelStats } from '../src/workers/pixelStats';

const state = useWorkspaceStore.getState;
const pixels = {
  width: 2, height: 1,
  data: new Uint8ClampedArray([255, 10, 2, 255, 255, 11, 0, 100]),
};

afterEach(() => {
  state().clearImage();
  useWorkspaceStore.setState(useWorkspaceStore.getInitialState());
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
