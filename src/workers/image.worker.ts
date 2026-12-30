import { buildProvenanceGraph } from '../core/inspector/provenanceGraph';
import { assertionMarkers, signals } from '../core/ai/signals';
import { v2 } from './v2';
import { redactPixels } from '../core/redaction/redactPixels';
import type { RedactionStroke, OpticalMetadataReport } from '../types/v2';
import { vaultApi } from './vaultApi';
import type { ConversionOptions, ConversionResult } from '../types/image';
import { convertImage } from '../core/sanitizer/convert';
import * as Comlink from 'comlink';
import type {
  CleanProofReport,
  ExportFormat,
  RawPixelBuffer,
  SanitizeOptions,
  SanitizeResult,
} from '../types/image';
import type { InspectResult } from '../types/metadata';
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

import { plainEnglishSummary } from '../core/inspector/plainEnglishSummary';
import { buildEvidence } from '../core/metadata/evidence';
import { applyEla } from '../core/forensics/ela';
import { encodeExactPng, decodeExactPng } from '../core/watermark/exactPng';
import { pixelStats } from './pixelStats';

export type InspectResponse = InspectResult & { optical: OpticalMetadataReport; signals?: ReturnType<typeof signals> };

async function decode(buffer: ArrayBuffer) {
  return decodeExactPng(buffer) ?? decodeImageToRawPixels(buffer);
}

export interface SanitizeResponse {
  result: SanitizeResult;
  proof: CleanProofReport;
}

const workerApi = {
  ...vaultApi,
  ...v2,
  buildProvenanceGraph,
  async applyRedaction(buffer: ArrayBuffer, strokes: RedactionStroke[]) {
    const { pixels, report } = redactPixels(await decode(buffer), strokes);
    const bytes = encodeExactPng(pixels);
    return Comlink.transfer({ bytes, report }, [bytes]);
  },
  async measurePixels(buffer: ArrayBuffer) {
    return pixelStats(await decode(buffer));
  },
  async inspectImage(buffer: ArrayBuffer, filename = '', includeStats = true): Promise<InspectResponse> {
    const [metadata, digest] = await Promise.all([
      parseImageMetadata(buffer),
      crypto.subtle.digest('SHA-256', buffer),
    ]);
    const sha256 = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
    const evidence = buildEvidence(buffer, filename, metadata);
    const risk = scorePrivacyRisk(metadata);
    const summary = plainEnglishSummary(metadata, evidence, risk);
    const report: InspectResponse = { summary, optical: v2.analyzeOpticalMetadata(metadata, buffer), metadata, risk, evidence, sha256, filename };
    try {
      if (includeStats) report.stats = pixelStats(await decode(buffer));
    } catch {
      // Header inspection still works for files without decodable pixels.
    }
    const markers = assertionMarkers(buffer, { metadata, markers: evidence.aiMarkers });
    report.signals = signals({ metadata, markers });
    if (metadata.thumbnail) {
      const copy = metadata.thumbnail.bytes.slice();
      metadata.thumbnail.bytes = copy;
      return Comlink.transfer(report, [copy.buffer]);
    }
    return report;
  },

  async convertImage(buffer: ArrayBuffer, options: ConversionOptions): Promise<ConversionResult> {
    const result = await convertImage(buffer, options);
    return Comlink.transfer(result, [result.buffer]);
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
    const pixels = await decode(buffer);
    return Comlink.transfer(pixels, [pixels.data.buffer]);
  },

  async encodePixelsToImage(
    pixels: RawPixelBuffer,
    format: ExportFormat,
    quality = 0.92
  ): Promise<ArrayBuffer> {
    const out = format === 'image/png'
      ? encodeExactPng(pixels)
      : await encodeRawPixelsToBuffer(pixels, format, quality);
    return Comlink.transfer(out, [out]);
  },

  async runForensics(pixels: RawPixelBuffer, params: ForensicParams): Promise<ForensicResult> {
    const start = performance.now();
    let outPixels: RawPixelBuffer;
    let note: string | undefined;

    switch (params.mode) {
      case 'ela':
        outPixels = await applyEla(pixels, params.quality, params.gain);
        note = 'ELA · JPEG quality ' + Math.round(params.quality * 100) + '% · gain ' + params.gain + '×';
        break;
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
