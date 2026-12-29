import { createElement } from 'react';
import type * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import { GlobalDropOverlay } from '../src/components/common/Dropzone';
import { useFileLaunch } from '../src/features/vault/useFileLaunch';
import { useWorkspaceStore } from '../src/store/useWorkspaceStore';
import { imageEngine } from '../src/workers/workerClient';

const { setDragging, cleanups } = vi.hoisted(() => ({
  setDragging: vi.fn(), cleanups: [] as (() => void)[],
}));

// Run both global listeners against one event target, including capture listeners.
vi.mock('react', async importOriginal => ({
  ...await importOriginal<typeof React>(),
  useEffect(effect: () => void | (() => void)) {
    const cleanup = effect();
    if (cleanup) cleanups.push(cleanup);
  },
  useState: () => [false, setDragging],
}));

it('dismisses the overlay immediately on an invalid vault drop and reports the header error', async () => {
  const target = new EventTarget();
  class FileDrag extends Event {
    dataTransfer = { types: ['Files'], files: [new File(['bad'], 'invalid.vj')] };
  }
  vi.stubGlobal('window', target);
  vi.stubGlobal('DragEvent', FileDrag);
  vi.stubGlobal('Element', class {});
  vi.stubGlobal('HTMLInputElement', class {});
  vi.spyOn(imageEngine, 'inspectVjHeader').mockRejectedValue(new Error('Invalid vault header'));
  try {
    useFileLaunch();
    renderToStaticMarkup(createElement(GlobalDropOverlay));
    target.dispatchEvent(new FileDrag('dragenter'));
    expect(setDragging).toHaveBeenLastCalledWith(true);
    target.dispatchEvent(new FileDrag('drop'));
    expect(setDragging).toHaveBeenLastCalledWith(false);
    await vi.waitFor(() => expect(useWorkspaceStore.getState().error).toBe('Invalid vault header'));
    expect(imageEngine.inspectVjHeader).toHaveBeenCalledOnce();
  } finally {
    cleanups.forEach(cleanup => cleanup());
    vi.unstubAllGlobals();
  }
});
