import * as ort from 'onnxruntime-web/wasm';
import wasmUrl from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url';
import { get, setMany } from 'idb-keyval';
import { binaryScores } from '../core/ai/binaryScores';
import { tensorSpec, validateFiles, type CustomOptions, type ImportSource, type SavedModel } from '../core/ai/customSpec';
import { evaluateDetection } from '../core/ai/evaluateDetection';
import { assertionMarkers } from '../core/ai/signals';
import type { DetectionOptions } from '../core/ai/aiImageDetector';

ort.env.wasm.numThreads = 1;
ort.env.wasm.wasmPaths = { wasm: new URL(wasmUrl, self.location.href).href };

export type Command = { source: ImportSource; options: CustomOptions } |
  { id: string; image: ArrayBuffer; detection: DetectionOptions };

interface Entry {
  options: CustomOptions;
  model: File;
  weights?: File;
  config?: File;
}

async function classify(session: ort.InferenceSession, spec: ReturnType<typeof tensorSpec>, image: ArrayBuffer, flip: boolean) {
  const { width, height, nchw, mean, std, labels, classes } = spec;
  const ctx = new OffscreenCanvas(width, height).getContext('2d');
  if (!ctx) throw Error();
  const bitmap = await createImageBitmap(new Blob([image]));
  try { ctx.drawImage(bitmap, 0, 0, width, height); } finally { bitmap.close(); }
  const pixels = ctx.getImageData(0, 0, width, height).data;
  const plane = width * height;
  const data = new Float32Array(plane * 3);
  for (let i = 0; i < plane; i++) {
    for (let c = 0; c < 3; c++) {
      data[nchw ? c * plane + i : i * 3 + c] = (pixels[i * 4 + c]! / 255 - mean[c]!) / std[c]!;
    }
  }
  const input = new ort.Tensor('float32', data, nchw ? [1,3,height,width] : [1,height,width,3]);
  try {
    const outputs = await session.run({ [session.inputNames[0]!]: input });
    try {
      const output = outputs[session.outputNames[0]!];
      if (!output || output.dims.join() !== '1,' + classes || !(output.data instanceof Float32Array)) throw Error();
      return binaryScores(output.data, labels, flip, true);
    } finally { Object.values(outputs).forEach(t => t.dispose()); }
  } finally { input.dispose(); }
}

async function execute(command: Command) {
  const start = performance.now();
  const entry = 'source' in command ? { ...command.source, options: command.options } : await get<Entry>(command.id);
  if (!entry?.model) throw Error();
  validateFiles(entry);
  const { model, weights, config, options } = entry;
  const settings = config ? JSON.parse(await config.text()) : {};
  if (!settings || typeof settings !== 'object' || Array.isArray(settings)) throw Error();
  const session = await ort.InferenceSession.create(new Uint8Array(await model.arrayBuffer()), {
    executionProviders: ['wasm'], logSeverityLevel: 4,
    externalData: weights ? [{ path: weights.name, data: new Uint8Array(await weights.arrayBuffer()) }] : undefined,
  });
  try {
    const spec = tensorSpec(session, options, settings);
    binaryScores(new Float32Array(spec.classes), spec.labels, options.flip, true);
    if ('source' in command) {
      const id = 'onnx:' + crypto.randomUUID();
      const item: SavedModel = {
        id, name: options.name.trim().slice(0, 80) || model.name, bytes: model.size + (weights?.size ?? 0),
        spec: (spec.nchw ? 'NCHW' : 'NHWC') + ' · ' + spec.width + '×' + spec.height + ' · ' +
          (spec.classes === 1 ? 'Sigmoid' : 'Softmax'),
      };
      await setMany([[id, { options, model, weights, config }], ['info:' + id, item]]);
      return item;
    }
    const scores = await classify(session, spec, command.image, options.flip);
    const result = evaluateDetection(scores, { ...command.detection, markers: assertionMarkers(command.image, command.detection) });
    return { ...result, modelId: command.id, backend: 'wasm', globalScore: scores[0]!.score,
      durationMs: performance.now() - start };
  } finally { await session.release(); }
}

self.onmessage = ({ data }: MessageEvent<Command>) => {
  void execute(data).then(value => self.postMessage(value), () => self.postMessage('onnx.invalid'));
};
