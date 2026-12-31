import factoryUrl from 'onnxruntime-web/ort-wasm-simd-threaded.asyncify.mjs?url';
import binaryUrl from 'onnxruntime-web/ort-wasm-simd-threaded.asyncify.wasm?url';

// Only fixed, same-origin build assets. No model or image data participates in these URLs.
export async function localRuntime() {
  const factory = new URL(factoryUrl, self.location.href).href;
  const parts = import.meta.env.PROD
    ? [0, 1].map(i => binaryUrl.replace('.asyncify-', '.part' + i + '-')) : [binaryUrl];
  const buffers = await Promise.all(parts.map(async path => {
    const response = await fetch(path, { credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error' });
    if (!response.ok) throw Error('onnx.invalid');
    return response.arrayBuffer();
  }));
  return { factory, binary: await new Blob(buffers).arrayBuffer() };
}
