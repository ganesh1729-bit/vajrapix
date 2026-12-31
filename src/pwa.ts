/// <reference types="vite-plugin-pwa/client" />
import type { registerSW } from 'virtual:pwa-register';
import { create } from 'zustand';
import { isNative } from './lib/nativeBridge';
import { useWorkspaceStore } from './store/useWorkspaceStore';

export const useUpdatePrompt = create(() => ({ available: false, visible: false }));

export function hasSession(state: ReturnType<typeof useWorkspaceStore.getState>) {
  return Boolean(state.previewUrl || state.originalBuffer || state.file || state.vault ||
    state.batch.length || state.history.length || state.isLoading);
}

export function startUpdates(register: typeof registerSW) {
  if (isNative()) return;
  const workers = navigator.serviceWorker;
  if (!workers) return;

  let controlled = Boolean(workers.controller);
  let handled = false;
  workers.addEventListener('controllerchange', () => {
    if (handled || !workers.controller) return;
    if (!controlled) {
      controlled = true;
      return;
    }
    handled = true;
    if (hasSession(useWorkspaceStore.getState())) {
      useUpdatePrompt.setState({ available: true, visible: true });
    } else {
      window.location.reload();
    }
  });

  register({
    immediate: true,
    // Suppress the plugin's second, unconditional reload on activation.
    onNeedReload: () => {},
    onRegisteredSW(_, registration) {
      if (!registration) return;
      let lastResume = -Infinity;
      const check = () => {
        // Offline starts and transient failures retry on reconnect or resume.
        void registration.update().catch(() => {});
      };
      document.addEventListener('visibilitychange', () => {
        const now = performance.now();
        if (document.visibilityState !== 'visible' || now - lastResume < 60_000) return;
        lastResume = now;
        check();
      });
      window.addEventListener('online', check);
      check();
    },
  });
}

export async function clearOfflineCache() {
  if (!navigator.onLine || hasSession(useWorkspaceStore.getState())) return;
  const registration = await navigator.serviceWorker.getRegistration();
  const names = await caches.keys();
  if (registration) await registration.unregister();
  // Leave model downloads and unrelated origin storage alone.
  await Promise.all(names.filter(name => name === 'vajrapix-tools' ||
    (name.startsWith('workbox-precache-') && name.endsWith(location.origin + '/')))
    .map(name => caches.delete(name)));
  if (!hasSession(useWorkspaceStore.getState())) window.location.reload();
}
