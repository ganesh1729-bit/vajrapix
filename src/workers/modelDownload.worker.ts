import { limit, modelUrl } from '../core/ai/customSpec';

// One-shot direct downloads. This worker never receives image data or follows redirects.
self.onmessage = async ({ data }: MessageEvent<string>) => {
  try {
    const response = await fetch(modelUrl(data), {
      credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error', cache: 'no-store',
      signal: AbortSignal.timeout(120000),
    });
    if (response.status !== 200 || !response.body) throw Error();
    if (Number(response.headers.get('content-length')) > limit) return self.postMessage('onnx.invalid');
    let size = 0;
    const stream = response.body.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        size += chunk.length;
        if (size > limit) throw Error('onnx.invalid');
        controller.enqueue(chunk);
      },
    }));
    const buffer = await new Response(stream).arrayBuffer();
    self.postMessage(buffer, { transfer: [buffer] });
  } catch (error) {
    self.postMessage(error instanceof Error && error.message === 'onnx.invalid' ? error.message : 'onnx.cors');
  }
};
