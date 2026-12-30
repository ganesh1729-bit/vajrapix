import type { BatchProgress } from '../types/v2';
export { derivePrfKey, registerPasskeyForVault, isPrfSupported } from '../core/vault/webauthnPrf';
export { ARGON2_PRESETS } from '../core/vault/argon2';
import type { ConversionOptions, ConversionResult } from '../types/image';
import * as Comlink from 'comlink';
import type { ImageWorkerApi, InspectResponse, SanitizeResponse } from './image.worker';
import type { ExportFormat, RawPixelBuffer, SanitizeOptions } from '../types/image';
import type { ForensicParams, ForensicResult } from '../types/forensics';
import type {
  LsbCapacityInfo,
  LsbDecodeResult,
  LsbEncodeOpts,
  LsbEncodeResult,
  VisibleWatermarkOpts,
} from '../types/watermark';

let rawWorker: Worker | null = null;
let workerProxy: Comlink.Remote<ImageWorkerApi> | null = null;

// Comlink cannot reject outstanding requests when its underlying Worker dies.
const pending = new Set<(reason: Error) => void>();

function request<T>(invoke: (worker: Comlink.Remote<ImageWorkerApi>) => Promise<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const work = invoke(getWorker());
    pending.add(reject);
    work.then(resolve, reject).finally(() => pending.delete(reject));
  });
}

function getWorker(): Comlink.Remote<ImageWorkerApi> {
  if (!workerProxy) {
    rawWorker = new Worker(new URL('./image.worker.ts', import.meta.url), {
      type: 'module',
    });
    const worker = rawWorker;
    const fail = () => {
      if (worker === rawWorker) terminateImageWorker(new Error('Image worker failed. Reload the image to retry.'));
    };
    worker.addEventListener('error', fail);
    worker.addEventListener('messageerror', fail);
    workerProxy = Comlink.wrap<ImageWorkerApi>(worker);
  }
  return workerProxy;
}

/**
 * Terminates the active worker (useful if a user cancels a heavy 48MP task
 * or resets the workspace). The next call transparently spawns a fresh worker.
 */
export function terminateImageWorker(reason = new Error('Processing cancelled.')): void {
  for (const reject of pending) reject(reason);
  pending.clear();
  if (workerProxy) {
    workerProxy[Comlink.releaseProxy]();
    workerProxy = null;
  }
  if (rawWorker) {
    rawWorker.terminate();
    rawWorker = null;
  }
}

/**
 * Clones buffers before Comlink transfer so the UI workspace store never
 * ends up holding a detached (0-byte) ArrayBuffer.
 */
function cloneForTransfer(buffer: ArrayBuffer): ArrayBuffer {
  return buffer.slice(0);
}

function clonePixelsForTransfer(pixels: RawPixelBuffer): RawPixelBuffer {
  return {
    data: new Uint8ClampedArray(pixels.data),
    width: pixels.width,
    height: pixels.height,
  };
}

type Args<K extends keyof ImageWorkerApi> = Parameters<ImageWorkerApi[K]>;

export const imageEngine = {
  buildProvenanceGraph: (...args: Args<'buildProvenanceGraph'>) => request(w => w.buildProvenanceGraph(...args)),
  compressImage: (...args: Args<'compressImage'>) => request(w => w.compressImage(...args)),
  applyRedaction: (...args: Args<'applyRedaction'>) => request(w => w.applyRedaction(...args)),
  analyzeOpticalMetadata: (...args: Args<'analyzeOpticalMetadata'>) => request(w => w.analyzeOpticalMetadata(...args)),
  estimateSubjectDistance: (...args: Args<'estimateSubjectDistance'>) => request(w => w.estimateSubjectDistance(...args)),
  distancePresets: () => request(w => w.distancePresets()),
  generateBrandedVaultCoverPng: () => request(w => w.generateBrandedVaultCoverPng()),
  blurCover: (buffer: ArrayBuffer) => request(w => w.blurCover(buffer)),
  runBatchPipeline: (entries: Args<'runBatchPipeline'>[0], options: Args<'runBatchPipeline'>[1],
    progress: (value: BatchProgress) => void) =>
    request(w => w.runBatchPipeline(entries, options, Comlink.proxy(progress))),
  generateKeys: () => request(w => w.generateKeys()),
  inspectVjHeader: (input: Parameters<ImageWorkerApi['inspectVjHeader']>[0]) => request(w => w.inspectVjHeader(input)),
  lockToVj: (input: Parameters<ImageWorkerApi['lockToVj']>[0]) => request(w => w.lockToVj(input)),
  unlockFromVj: (input: Parameters<ImageWorkerApi['unlockFromVj']>[0]) => request(w => w.unlockFromVj(input)),
  createPolyglotPng: (input: Parameters<ImageWorkerApi['createPolyglotPng']>[0]) => request(w => w.createPolyglotPng(input)),
  extractVjFromPolyglotPng: (input: Parameters<ImageWorkerApi['extractVjFromPolyglotPng']>[0]) => request(w => w.extractVjFromPolyglotPng(input)),
  createSelfDecryptingHtml: (input: Parameters<ImageWorkerApi['createSelfDecryptingHtml']>[0]) => request(w => w.createSelfDecryptingHtml(input)),
  createEncryptedPdf: (input: Parameters<ImageWorkerApi['createEncryptedPdf']>[0]) => request(w => w.createEncryptedPdf(input)),
  recipientBytes: (input: Parameters<ImageWorkerApi['recipientBytes']>[0]) => request(w => w.recipientBytes(input)),
  privateKey: (input: Parameters<ImageWorkerApi['privateKey']>[0]) => request(w => w.privateKey(input)),
  measurePixels(buffer: ArrayBuffer) {
    const copy = cloneForTransfer(buffer);
    return request(worker => worker.measurePixels(Comlink.transfer(copy, [copy])));
  },
  inspectImage(buffer: ArrayBuffer, filename = '', includeStats = true): Promise<InspectResponse> {
    const copy = cloneForTransfer(buffer);
    return request(worker => worker.inspectImage(Comlink.transfer(copy, [copy]), filename, includeStats));
  },

  convertImage(buffer: ArrayBuffer, options: ConversionOptions): Promise<ConversionResult> {
    const copy = cloneForTransfer(buffer);
    return request(worker => worker.convertImage(Comlink.transfer(copy, [copy]), options));
  },

  sanitizeImage(
    buffer: ArrayBuffer,
    options: SanitizeOptions
  ): Promise<SanitizeResponse> {
    const copy = cloneForTransfer(buffer);
    return request(worker => worker.sanitizeImage(Comlink.transfer(copy, [copy]), options));
  },

  decodeImageToPixels(buffer: ArrayBuffer): Promise<RawPixelBuffer> {
    const copy = cloneForTransfer(buffer);
    return request(worker => worker.decodeImageToPixels(Comlink.transfer(copy, [copy])));
  },

  encodePixelsToImage(
    pixels: RawPixelBuffer,
    format: ExportFormat,
    quality = 0.92
  ): Promise<ArrayBuffer> {
    const copy = clonePixelsForTransfer(pixels);
    return request(worker => worker.encodePixelsToImage(
      Comlink.transfer(copy, [copy.data.buffer]),
      format,
      quality
    ));
  },

  runForensics(
    pixels: RawPixelBuffer,
    params: ForensicParams
  ): Promise<ForensicResult> {
    const copy = clonePixelsForTransfer(pixels);
    return request(worker => worker.runForensics(
      Comlink.transfer(copy, [copy.data.buffer]),
      params
    ));
  },

  applyVisibleWatermark(
    pixels: RawPixelBuffer,
    opts: VisibleWatermarkOpts
  ): Promise<RawPixelBuffer> {
    const copy = clonePixelsForTransfer(pixels);
    return request(worker => worker.applyVisibleWatermark(
      Comlink.transfer(copy, [copy.data.buffer]),
      opts
    ));
  },

  getLsbCapacity(
    pixels: RawPixelBuffer,
    bitsPerChannel: 1 | 2 = 1
  ): Promise<LsbCapacityInfo> {
    const copy = clonePixelsForTransfer(pixels);
    return request(worker => worker.getLsbCapacity(
      Comlink.transfer(copy, [copy.data.buffer]),
      bitsPerChannel
    ));
  },

  encodeLsbWatermark(
    pixels: RawPixelBuffer,
    opts: LsbEncodeOpts
  ): Promise<LsbEncodeResult> {
    const copy = clonePixelsForTransfer(pixels);
    return request(worker => worker.encodeLsbWatermark(
      Comlink.transfer(copy, [copy.data.buffer]),
      opts
    ));
  },

  decodeLsbWatermark(
    pixels: RawPixelBuffer,
    passphrase?: string
  ): Promise<LsbDecodeResult> {
    const copy = clonePixelsForTransfer(pixels);
    return request(worker => worker.decodeLsbWatermark(
      Comlink.transfer(copy, [copy.data.buffer]),
      passphrase
    ));
  },
};
