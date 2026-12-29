import { useEffect } from 'react';
import { beginFileLaunch, useWorkspaceStore } from '../../store/useWorkspaceStore';

type Launch = { files: Pick<FileSystemFileHandle, 'getFile'>[] };
type Queue = { setConsumer(callback: (launch: Launch) => Promise<void>): void };

export function listenForLaunches(queue: Queue) {
  let active = true;
  queue.setConsumer(async ({ files }) => {
    const handle = files[0];
    if (!active || !handle) return;
    const current = beginFileLaunch();
    const store = useWorkspaceStore.getState();
    store.setLoading(true, 'Opening file locally…');
    try {
      const file = await handle.getFile();
      if (active && current()) await store.loadImageFile(file);
    } catch {
      if (!active || !current()) return;
      store.setLoading(false);
      store.setError('Could not open this file. Drop it here to try again.');
    }
  });
  return () => { active = false; };
}

export function useFileLaunch() {
  useEffect(() => {
    const queue = (window as Window & { launchQueue?: Queue }).launchQueue;
    if (queue) return listenForLaunches(queue);
  }, []);
}
