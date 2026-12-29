import { useEffect } from 'react';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';

type Launch = { files: FileSystemFileHandle[] };
type Queue = { setConsumer(callback: (launch: Launch) => void): void };

export function useFileLaunch() {
  useEffect(() => {
    const queue = (window as Window & { launchQueue?: Queue }).launchQueue;
    const store = useWorkspaceStore.getState;
    let active = true;
    queue?.setConsumer(async ({ files }) => {
      try {
        const file = await files[0]?.getFile();
        if (active && file) await store().loadImageFile(file);
      } catch {
        if (active) store().setError('Could not open this file. Drop it here to try again.');
      }
    });
    // Handle native vaults before image-only drop targets filter by MIME.
    function accept(event: Event) {
      const input = event.target;
      if (input instanceof HTMLInputElement && input.type === 'file' && input.accept.includes('image/')
        && !input.accept.includes('.vj') && !input.closest('[data-cover]')) input.accept += ',.vj';
    }
    function load(event: Event) {
      const input = event.target;
      const file = event instanceof DragEvent ? event.dataTransfer?.files[0]
        : input instanceof HTMLInputElement ? input.files?.[0] : undefined;
      if (!file || !/\.vj(\.png)?$/i.test(file.name) || (input instanceof Element && input.closest('[data-cover]'))) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (input instanceof HTMLInputElement && input.type === 'file') input.value = '';
      void store().loadImageFile(file);
    }
    const allowDrop = (event: DragEvent) => {
      if (event.dataTransfer?.types.includes('Files')) event.preventDefault();
    };
    window.addEventListener('dragover', allowDrop, true);
    window.addEventListener('click', accept, true);
    window.addEventListener('change', load, true);
    window.addEventListener('drop', load, true);
    return () => {
      active = false;
      window.removeEventListener('dragover', allowDrop, true);
      window.removeEventListener('click', accept, true);
      window.removeEventListener('change', load, true);
      window.removeEventListener('drop', load, true);
    };
  }, []);
}
