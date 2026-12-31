import { modelFetch } from '../core/ai/modelNetwork';
import { limit, modelUrl } from '../core/ai/customSpec';
import * as Comlink from 'comlink';
import { runAiDetection } from '../core/ai/aiImageDetector';
import { runDepthEstimation } from '../core/ai/depthEstimator';
import { runPiiScan, piiBoxesToRedactionStrokes } from '../core/ai/piiDetector';
import {
  clearModelCache, disposeAllPipelines, getCacheStatus, getCapabilities,
  type ImageInput, type Progress,
} from '../core/ai/runtime';

// Serialize inference and cache mutations so a session cannot be disposed mid-call.
let tail = Promise.resolve();
function enqueue<T>(operation: () => Promise<T>) {
  const result = tail.then(operation);
  tail = result.then(() => undefined, () => undefined);
  return result;
}

function inference<O, R>(run: (input: ImageInput, options: O, emit?: Progress) => Promise<R>) {
  return (input: ImageInput, options: O, emit?: Progress) => enqueue(async () => {
    try {
      return await run(input, options, emit);
    } finally {
      (emit as Comlink.Remote<Progress> | undefined)?.[Comlink.releaseProxy]();
    }
  });
}

const api = {
  download: (source: string) => enqueue(async () => {
    const url = modelUrl(source);
    if (new URL(url).origin !== 'https://huggingface.co') throw Error('onnx.url');
    const response = await modelFetch(url);
    if (Number(response.headers.get('content-length')) > limit) {
      await response.body?.cancel();
      throw Error('onnx.invalid');
    }
    const buffer = await response.arrayBuffer();
    return Comlink.transfer(buffer, [buffer]);
  }),
  piiBoxesToRedactionStrokes,
  getCapabilities,
  getCacheStatus: (...args: Parameters<typeof getCacheStatus>) => enqueue(() => getCacheStatus(...args)),
  clearModelCache: (...args: Parameters<typeof clearModelCache>) => enqueue(() => clearModelCache(...args)),
  runAiDetection: inference(runAiDetection),
  runDepthEstimation: inference(async (...args: Parameters<typeof runDepthEstimation>) => {
    const result = await runDepthEstimation(...args);
    return Comlink.transfer(result, [result.normalizedDepth.buffer, result.heatmapRgba.buffer]);
  }),
  runPiiScan: inference(runPiiScan),
  disposeAll: () => enqueue(disposeAllPipelines),
};

export type AiWorkerApi = typeof api;
Comlink.expose(api);
