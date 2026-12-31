import { isTauri } from '@tauri-apps/api/core';

export const isNative = isTauri;

export async function saveFile(blob: Blob, filename: string): Promise<boolean> {
  if (isNative()) {
    const { save } = await import('@tauri-apps/plugin-dialog');
    const path = await save({ defaultPath: filename.split(/[\\/]/).pop()?.replace(/[<>:"|?*]/g, '_') || 'export' });
    if (!path) return false;
    const { writeFile } = await import('@tauri-apps/plugin-fs');
    await writeFile(path, new Uint8Array(await blob.arrayBuffer()));
    return true;
  }
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  try {
    link.click();
  } finally {
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return true;
}

export function handleExternalLinks(onError: () => void) {
  if (!isNative()) return;
  document.addEventListener('click', event => {
    const link = event.target instanceof Element ? event.target.closest('a') : null;
    if (!link || event.defaultPrevented || link.origin === location.origin ||
        !['https:', 'mailto:'].includes(link.protocol)) return;
    event.preventDefault();
    void import('@tauri-apps/plugin-opener').then(({ openUrl }) => openUrl(link.href)).catch(onError);
  });
}

function openedFile(name: string, buffer: ArrayBuffer) {
  const bytes = new Uint8Array(buffer);
  const brand = String.fromCharCode(...bytes.slice(8, 12));
  const mime = bytes[0] === 0xff ? 'jpeg' : bytes[0] === 0x89 ? 'png' :
    bytes[0] === 0x52 ? 'webp' : bytes[0] === 0x47 ? 'gif' :
    brand === 'avif' ? 'avif' : brand.startsWith('hei') ? 'heic' : '';
  const vault = String.fromCharCode(...bytes.slice(0, 4)) === 'VJIM';
  const filename = name || (vault ? 'vault.vj' : 'image.' + (mime || 'bin'));
  return new File([buffer], filename, { type: mime ? 'image/' + mime : '' });
}

// Listen before draining the cold-start queue. Serial reads also preserve batch order.
export async function watchLaunches(receive: (files: File[]) => Promise<void>, failed: () => void) {
  const { listen } = await import('@tauri-apps/api/event');
  const { invoke } = await import('@tauri-apps/api/core');
  let pending = Promise.resolve();
  function drain() {
    pending = pending.then(async () => {
      const names = await invoke<string[]>('launch_names');
      const files: File[] = [];
      for (const name of names) {
        try {
          const data = await invoke<ArrayBuffer | number[]>('read_launch');
          files.push(openedFile(name, Array.isArray(data) ? Uint8Array.from(data).buffer : data));
        } catch { failed(); }
      }
      if (files.length) await receive(files);
    }).catch(failed);
  }
  await listen('launch-files', drain);
  drain();
}
