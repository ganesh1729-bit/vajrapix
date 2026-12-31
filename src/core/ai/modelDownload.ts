// Validate while Transformers streams the weights, before it writes to Cache Storage.
// Avoid cloning the response or allocating a second model-sized buffer.
export function checkedWeights(response: Response) {
  const length = response.headers.get('content-length');
  const expected = Number(length);
  if (response.status !== 200 || !response.body || response.headers.has('content-range')
    || !length || !/^\d+$/.test(length) || !Number.isSafeInteger(expected) || expected <= 0
    || /html/i.test(response.headers.get('content-type') ?? '')) {
    throw new Error('Invalid ONNX download (HTTP ' + response.status + ', length ' + length + ')');
  }
  let received = 0;
  let sniffing = true;
  const body = response.body.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      received += chunk.byteLength;
      if (received > expected) throw new Error('Oversized ONNX download');
      if (sniffing) {
        const first = chunk.find(byte => ![9, 10, 13, 32].includes(byte));
        if (first === 60) throw new Error('HTML instead of ONNX weights');
        sniffing = first === undefined;
      }
      controller.enqueue(chunk);
    },
    flush() {
      if (sniffing || received !== expected) throw new Error('Incomplete ONNX download: ' + received + '/' + expected);
    },
  }));
  return new Response(body, { headers: response.headers });
}
