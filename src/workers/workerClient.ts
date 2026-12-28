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

function getWorker(): Comlink.Remote<ImageWorkerApi> {
  if (!workerProxy) {
    rawWorker = new Worker(new URL('./image.worker.ts', import.meta.url), {
      type: 'module',
    });
    workerProxy = Comlink.wrap<ImageWorkerApi>(rawWorker);
  }
  return workerProxy;
}

/**
 * Terminates the active worker (useful if a user cancels a heavy 48MP task
 * or resets the workspace). The next call transparently spawns a fresh worker.
 */
export function terminateImageWorker(): void {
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

export const imageEngine = {
  inspectImage(buffer: ArrayBuffer): Promise<InspectResponse> {
    const copy = cloneForTransfer(buffer);
    return getWorker().inspectImage(Comlink.transfer(copy, [copy]));
  },

  sanitizeImage(
    buffer: ArrayBuffer,
    options: SanitizeOptions
  ): Promise<SanitizeResponse> {
    const copy = cloneForTransfer(buffer);
    return getWorker().sanitizeImage(Comlink.transfer(copy, [copy]), options);
  },

  decodeImageToPixels(buffer: ArrayBuffer): Promise<RawPixelBuffer> {
    const copy = cloneForTransfer(buffer);
    return getWorker().decodeImageToPixels(Comlink.transfer(copy, [copy]));
  },

  encodePixelsToImage(
    pixels: RawPixelBuffer,
    format: ExportFormat,
    quality = 0.92
  ): Promise<ArrayBuffer> {
    const copy = clonePixelsForTransfer(pixels);
    return getWorker().encodePixelsToImage(
      Comlink.transfer(copy, [copy.data.buffer]),
      format,
      quality
    );
  },

  runForensics(
    pixels: RawPixelBuffer,
    params: ForensicParams
  ): Promise<ForensicResult> {
    const copy = clonePixelsForTransfer(pixels);
    return getWorker().runForensics(
      Comlink.transfer(copy, [copy.data.buffer]),
      params
    );
  },

  applyVisibleWatermark(
    pixels: RawPixelBuffer,
    opts: VisibleWatermarkOpts
  ): Promise<RawPixelBuffer> {
    const copy = clonePixelsForTransfer(pixels);
    return getWorker().applyVisibleWatermark(
      Comlink.transfer(copy, [copy.data.buffer]),
      opts
    );
  },

  getLsbCapacity(
    pixels: RawPixelBuffer,
    bitsPerChannel: 1 | 2 = 1
  ): Promise<LsbCapacityInfo> {
    const copy = clonePixelsForTransfer(pixels);
    return getWorker().getLsbCapacity(
      Comlink.transfer(copy, [copy.data.buffer]),
      bitsPerChannel
    );
  },

  encodeLsbWatermark(
    pixels: RawPixelBuffer,
    opts: LsbEncodeOpts
  ): Promise<LsbEncodeResult> {
    const copy = clonePixelsForTransfer(pixels);
    return getWorker().encodeLsbWatermark(
      Comlink.transfer(copy, [copy.data.buffer]),
      opts
    );
  },

  decodeLsbWatermark(
    pixels: RawPixelBuffer,
    passphrase?: string
  ): Promise<LsbDecodeResult> {
    const copy = clonePixelsForTransfer(pixels);
    return getWorker().decodeLsbWatermark(
      Comlink.transfer(copy, [copy.data.buffer]),
      passphrase
    );
  },
};
