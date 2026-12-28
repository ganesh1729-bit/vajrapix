import * as Comlink from 'comlink';
import type {
  CleanProofReport,
  ExportFormat,
  RawPixelBuffer,
  SanitizeOptions,
  SanitizeResult,
} from '../types/image';
import type { ParsedMetadata, PrivacyRiskReport } from '../types/metadata';
import type { ForensicParams, ForensicResult } from '../types/forensics';
import type {
  LsbCapacityInfo,
  LsbDecodeResult,
  LsbEncodeOpts,
  LsbEncodeResult,
  VisibleWatermarkOpts,
} from '../types/watermark';

import { parseImageMetadata } from '../core/metadata/exifParser';
import { scorePrivacyRisk } from '../core/metadata/riskScorer';
import {
  decodeImageToRawPixels,
  encodeRawPixelsToBuffer,
  stripMetadataAndExport,
} from '../core/sanitizer/stripAndExport';
import { verifyCleanedImage } from '../core/sanitizer/verifyClean';
import { extractBitPlane } from '../core/forensics/bitPlane';
import { applyClahe, applyLevelsStretch } from '../core/forensics/contrastStretch';
import { isolateColorChannel } from '../core/forensics/colorChannels';
import { computeFftSpectrum } from '../core/forensics/fft2d';
import { applyVisibleWatermark } from '../core/watermark/visibleOverlay';
import {
  calculateLsbCapacity,
  decodeLsbWatermark,
  encodeLsbWatermark,
} from '../core/watermark/lsbCodec';

export interface InspectResponse {
  metadata: ParsedMetadata;
  risk: PrivacyRiskReport;
}

export interface SanitizeResponse {
  result: SanitizeResult;
  proof: CleanProofReport;
}

const workerApi = {
  async inspectImage(buffer: ArrayBuffer): Promise<InspectResponse> {
    const metadata = await parseImageMetadata(buffer);
    const risk = scorePrivacyRisk(metadata);

    const transferables: Transferable[] = [];
    if (metadata.thumbnail) {
      // Ensure dedicated buffer before transfer
      const copy = metadata.thumbnail.bytes.slice();
      metadata.thumbnail.bytes = copy;
      transferables.push(copy.buffer);
    }

    return transferables.length > 0
      ? Comlink.transfer({ metadata, risk }, transferables)
      : { metadata, risk };
  },

  async sanitizeImage(
    buffer: ArrayBuffer,
    options: SanitizeOptions
  ): Promise<SanitizeResponse> {
    const beforeMeta = await parseImageMetadata(buffer);
    const result = await stripMetadataAndExport(buffer, options);
    const proof = await verifyCleanedImage(beforeMeta, result.buffer);

    return Comlink.transfer({ result, proof }, [result.buffer]);
  },

  async decodeImageToPixels(buffer: ArrayBuffer): Promise<RawPixelBuffer> {
    const pixels = await decodeImageToRawPixels(buffer);
    return Comlink.transfer(pixels, [pixels.data.buffer]);
  },

  async encodePixelsToImage(
    pixels: RawPixelBuffer,
    format: ExportFormat,
    quality = 0.92
  ): Promise<ArrayBuffer> {
    const out = await encodeRawPixelsToBuffer(pixels, format, quality);
    return Comlink.transfer(out, [out]);
  },

  runForensics(pixels: RawPixelBuffer, params: ForensicParams): ForensicResult {
    const start = performance.now();
    let outPixels: RawPixelBuffer;
    let note: string | undefined;

    switch (params.mode) {
      case 'bitplane':
        outPixels = extractBitPlane(pixels, params.bit, params.channel);
        note = `Bit plane ${params.bit} (${params.channel.toUpperCase()})`;
        break;
      case 'clahe':
        outPixels = applyClahe(pixels, params.clipLimit, params.tileGridSize);
        note = `CLAHE (clip=${params.clipLimit}, grid=${params.tileGridSize}×${params.tileGridSize})`;
        break;
      case 'levels':
        outPixels = applyLevelsStretch(
          pixels,
          params.blackPoint,
          params.whitePoint,
          params.gamma
        );
        note = `Levels [${params.blackPoint}..${params.whitePoint}], γ=${params.gamma}`;
        break;
      case 'channel':
        outPixels = isolateColorChannel(pixels, params.channel, params.invert);
        note = `Channel: ${params.channel}${params.invert ? ' (inverted)' : ''}`;
        break;
      case 'fft':
        outPixels = computeFftSpectrum(
          pixels,
          params.channel,
          params.boost,
          params.maxSize
        );
        note = `2D FFT Magnitude Spectrum (${outPixels.width}×${outPixels.height})`;
        break;
    }

    const durationMs = Number((performance.now() - start).toFixed(1));
    return Comlink.transfer(
      { pixels: outPixels, mode: params.mode, durationMs, note },
      [outPixels.data.buffer]
    );
  },

  applyVisibleWatermark(
    pixels: RawPixelBuffer,
    opts: VisibleWatermarkOpts
  ): RawPixelBuffer {
    const out = applyVisibleWatermark(pixels, opts);
    return Comlink.transfer(out, [out.data.buffer]);
  },

  getLsbCapacity(
    pixels: RawPixelBuffer,
    bitsPerChannel: 1 | 2 = 1
  ): LsbCapacityInfo {
    return calculateLsbCapacity(pixels, bitsPerChannel);
  },

  async encodeLsbWatermark(
    pixels: RawPixelBuffer,
    opts: LsbEncodeOpts
  ): Promise<LsbEncodeResult> {
    const result = await encodeLsbWatermark(pixels, opts);
    return Comlink.transfer(result, [result.pixels.data.buffer]);
  },

  async decodeLsbWatermark(
    pixels: RawPixelBuffer,
    passphrase?: string
  ): Promise<LsbDecodeResult> {
    return decodeLsbWatermark(pixels, passphrase);
  },
};

export type ImageWorkerApi = typeof workerApi;

Comlink.expose(workerApi);
