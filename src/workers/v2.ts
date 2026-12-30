import * as Comlink from 'comlink';
import { compressImage } from '../core/compress/compressor';
import { batchPipeline } from '../core/batch/batchPipeline';
import { convertImage } from '../core/sanitizer/convert';
import { stripMetadataAndExport } from '../core/sanitizer/stripAndExport';
import { estimateDistance, DISTANCE_REFERENCE_PRESETS } from '../core/forensics/distanceMath';
import { analyzeOpticalMetadata } from '../core/forensics/opticalAnalysis';
import { generateBrandedVaultCoverPng } from '../core/vault/brandedCover';
import { hasVaultSignature } from '../core/vault/polyglotPng';
import { ARGON2_PRESETS } from '../core/vault/argon2';
import { vaultApi } from './vaultApi';
import type { BatchInput, BatchProgress, BatchTaskKind, CompressOptions } from '../types/v2';
import type { ExportFormat } from '../types/image';

interface BatchOptions {
  task: BatchTaskKind;
  format: ExportFormat;
  password: string;
}

async function runBatchPipeline(entries: BatchInput[], options: BatchOptions,
  progress: (value: BatchProgress) => void) {
  const { task, format, password } = options;
  try {
    const result = await batchPipeline(entries, async ({ bytes, filename }) => {
      if (/\.vj(\.png)?$/i.test(filename) || hasVaultSignature(bytes)) {
        throw new Error('Vault skipped. Open it separately in Vault to protect its encrypted contents.');
      }
      const stem = filename.replace(/\.[^.]*$/, '');
      if (task === 'lock-vj') {
        if (!password.trim()) throw new Error('Enter a passphrase.');
        const clean = await stripMetadataAndExport(bytes, { format: 'image/png', quality: 1 });
        const locked = await vaultApi.lockToVj({
          payload: { imageBytes: clean.buffer, originalFilename: stem + '.png', mimeType: 'image/png',
            createdAt: new Date().toISOString(), sanitized: true, width: clean.width, height: clean.height },
          keys: [{ type: 'passphrase', passphrase: password, params: ARGON2_PRESETS.interactive }],
        });
        return { outputName: stem + '.vj', bytes: locked.vaultBytes };
      }
      const outputName = stem + '.' + format.slice(6);
      const settings = { format, quality: task === 'compress' ? 0.75 : 0.92 };
      if (task === 'compress') {
        const out = await compressImage(bytes, { ...settings, stripMetadata: true, mode: 'quality' });
        return { outputName, bytes: out.bytes };
      }
      const out = task === 'convert' ? await convertImage(bytes, settings)
        : await stripMetadataAndExport(bytes, settings);
      return { outputName, bytes: out.buffer };
    }, value => { void progress(value); });
    return Comlink.transfer(result, [...result.items.flatMap(item => item.ok ? [item.bytes] : []),
      ...(result.zipBytes ? [result.zipBytes] : [])]);
  } finally {
    if (Comlink.releaseProxy in progress) {
      const release = progress[Comlink.releaseProxy];
      if (typeof release === 'function') release();
    }
  }
}

export const v2 = {
  runBatchPipeline,
  analyzeOpticalMetadata,
  estimateSubjectDistance: estimateDistance,
  distancePresets: () => DISTANCE_REFERENCE_PRESETS,
  async compressImage(buffer: ArrayBuffer, options: CompressOptions) {
    const result = await compressImage(buffer, options);
    return Comlink.transfer(result, [result.bytes]);
  },
  generateBrandedVaultCoverPng() {
    return generateBrandedVaultCoverPng().slice().buffer;
  },
  async blurCover(buffer: ArrayBuffer) {
    const bitmap = await createImageBitmap(new Blob([buffer]));
    try {
      const scale = 720 / Math.max(bitmap.width, bitmap.height);
      const canvas = new OffscreenCanvas(Math.max(1, Math.round(bitmap.width * scale)),
        Math.max(1, Math.round(bitmap.height * scale)));
      const ctx = canvas.getContext('2d');
      if (!ctx || !('filter' in ctx)) throw new Error('Blur unavailable. Choose a different cover.');
      ctx.filter = 'blur(28px)';
      ctx.drawImage(bitmap, -60, -60, canvas.width + 120, canvas.height + 120);
      return (await canvas.convertToBlob()).arrayBuffer();
    } finally {
      bitmap.close();
    }
  },
};
