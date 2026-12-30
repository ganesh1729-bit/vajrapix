export function capabilities(browser: Window & typeof globalThis) {
  function encoding(mime: string) {
    try {
      const canvas = browser.document.createElement('canvas');
      canvas.width = canvas.height = 1;
      return canvas.toDataURL(mime).startsWith('data:' + mime + ';');
    } catch { return false; }
  }
  return {
    WebGPU: 'gpu' in browser.navigator && Boolean(browser.navigator.gpu),
    'Web Workers': typeof browser.Worker === 'function',
    OffscreenCanvas: typeof browser.OffscreenCanvas === 'function',
    'Web Crypto': Boolean(browser.crypto?.subtle),
    'WebP Encoding': encoding('image/webp'),
    'AVIF Encoding': encoding('image/avif'),
    'File System Access': 'showOpenFilePicker' in browser,
    'Offline Service Worker': Boolean(browser.navigator.serviceWorker),
  };
}
