import { delMany, getMany, keys } from 'idb-keyval';
import { modelUrl, validateFiles, type CustomOptions, type ImportSource, type SavedModel } from '../core/ai/customSpec';
import { aiEngine } from './aiWorkerClient';
import type { Command } from './custom.worker';
import type { AiDetectionResult } from '../types/v3';
import type { DetectionOptions } from '../core/ai/aiImageDetector';

let stop: (() => void) | undefined;
function once<T>(worker: Worker, payload: Command | string) {
  let timer: ReturnType<typeof setTimeout>;
  return new Promise<T>((resolve, reject) => {
    stop = () => reject(Error('onnx.invalid'));
    timer = setTimeout(stop, 150000);
    worker.onerror = worker.onmessageerror = stop;
    worker.onmessage = ({ data }: MessageEvent<T | string>) =>
      typeof data === 'string' ? reject(Error(data)) : resolve(data);
    worker.postMessage(payload);
  }).finally(() => { clearTimeout(timer); worker.terminate(); stop = undefined; });
}

function local<T>(command: Command) {
  return once<T>(new Worker(new URL('./custom.worker.ts', import.meta.url), { type: 'module' }), command);
}

export const customEngine = {
  cancel: () => stop?.(),
  async list() {
    const ids = (await keys()).filter(key => String(key).startsWith('info:onnx:'));
    return (await getMany<SavedModel>(ids)).filter((item): item is SavedModel => !!item);
  },
  remove: (models: SavedModel[]) => delMany(models.flatMap(m => [m.id, 'info:' + m.id])),
  run: (id: string, image: ArrayBuffer, detection: DetectionOptions) =>
    local<AiDetectionResult>({ id, image, detection }),
  async save(source: ImportSource, options: CustomOptions) {
    validateFiles(source);
    if (source.url) {
      const url = modelUrl(source.url, source.filename);
      const parsed = new URL(url);
      try {
        const bytes = parsed.origin === 'https://huggingface.co' ? await aiEngine.download(url)
          : await once<ArrayBuffer>(new Worker(new URL('./modelDownload.worker.ts', import.meta.url), { type: 'module' }), url);
        source = { model: new File([bytes], parsed.pathname.split('/').pop()!), config: source.config, weights: source.weights };
      } catch (error) {
        throw Error(error instanceof Error && error.message === 'onnx.invalid' ? error.message : 'onnx.cors');
      }
    }
    return local<SavedModel>({ source, options });
  },
};
