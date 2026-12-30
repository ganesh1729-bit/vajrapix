import type { Line } from 'tesseract.js';
import workerPath from 'tesseract.js/dist/worker.min.js?url';
import corePath from 'tesseract.js-core/tesseract-core-lstm.wasm.js?url';
import type { RedactionStroke } from '../../types/v2';
import type { PiiDetectionBox, PiiKind, PiiScanResult } from '../../types/v3';
import {
  getPipeline, ocrCachePath, resolveModel, toRawImage,
  type ImageInput, type ModelOptions, type Progress,
} from './runtime';

export interface ScanOptions extends ModelOptions {
  vision?: boolean;
  ocr?: boolean;
}

const patterns = [
  ['url', /\b(?:https?:\/\/|www\.)[^\s<>"']{1,2048}/gi],
  ['email', /[\w.%+-]{1,64}@[\w.-]{1,253}\.[a-z]{2,63}\b/gi],
  ['ip-address', /\b(?:\d{1,3}\.){3}\d{1,3}\b/g],
  ['phone', /(?<!\w)(?:\+|\()?\d(?:[ ().-]{0,3}\d){6,14}(?!\w)/g],
] as const;

function mask(kind: PiiKind, value: string) {
  if (kind === 'email') return value[0] + '•••@•••';
  if (kind === 'phone') {
    const digits = value.replace(/\D/g, '');
    return (value.startsWith('+91') ? '+91 ' : '') + '••••••' + digits.slice(-4);
  }
  return kind === 'url' ? '•••.•••/•••' : '•••.•••.•••.•••';
}

export function extractPii(text: string) {
  const hits: { kind: PiiKind; start: number; end: number; redactedPreview: string }[] = [];
  const occupied = new Uint8Array(text.length);
  for (const [kind, pattern] of patterns) {
    for (const match of text.matchAll(pattern)) {
      const start = match.index, value = match[0], end = start + value.length;
      if (occupied.subarray(start, end).some(Boolean)) continue;
      if (kind === 'ip-address' && value.split('.').some(n => Number(n) > 255)) continue;
      if (kind === 'phone' && !value.startsWith('+') && value.replace(/\D/g, '').length < 10) continue;
      occupied.fill(1, start, end);
      hits.push({ kind, start, end, redactedPreview: mask(kind, value) });
    }
  }
  return hits.sort((a, b) => a.start - b.start);
}

function scanLine(line: Line, boxes: PiiDetectionBox[]) {
  let text = '';
  const spans = line.words.map(word => {
    if (text) text += ' ';
    const start = text.length;
    text += word.text;
    return { start, end: text.length, bbox: word.bbox };
  });
  let cursor = 0;
  for (const hit of extractPii(text || line.text)) {
    while (cursor < spans.length && spans[cursor]!.end <= hit.start) cursor++;
    let { x0, y0, x1, y1 } = spans[cursor]?.bbox ?? line.bbox;
    for (let i = cursor + 1; i < spans.length && spans[i]!.start < hit.end; i++) {
      const b = spans[i]!.bbox;
      x0 = Math.min(x0, b.x0);
      y0 = Math.min(y0, b.y0);
      x1 = Math.max(x1, b.x1);
      y1 = Math.max(y1, b.y1);
    }
    boxes.push({
      id: 'ocr-' + boxes.length, source: 'ocr', label: hit.kind, kind: hit.kind,
      x: x0, y: y0, width: x1 - x0, height: y1 - y0, redactedPreview: hit.redactedPreview,
      confidence: Math.max(0, Math.min(1, line.confidence / 100)),
    });
  }
}

async function recognize(blob: Blob, modelId: string, boxes: PiiDetectionBox[], emit?: Progress) {
  const { createWorker } = await import('tesseract.js');
  const task = 'pii-ocr';
  emit?.({ task, modelId, status: 'loading', progress: 0 });
  // Tesseract can report language initialization failures only via errorHandler.
  const worker = await new Promise<Awaited<ReturnType<typeof createWorker>>>((resolve, reject) => {
    createWorker('eng', undefined, {
      workerBlobURL: false, workerPath, corePath, cachePath: ocrCachePath,
      errorHandler: () => reject(new Error('OCR could not load. Check the English language download.')),
      logger: event => emit?.({ task, modelId, status: event.status.includes('traineddata') ? 'downloading' : 'loading',
        message: event.status, progress: event.progress * 100 }),
    }).then(resolve, reject);
  }).catch(() => {
    // v7 does not expose the nested worker handle until initialization succeeds.
    // Signal the client to retire its owning worker, including all child workers.
    const error = new Error('OCR could not load. Check the English language download.');
    error.name = 'OcrInitializationError';
    throw error;
  });
  try {
    const { data } = await worker.recognize(blob, {}, { blocks: true });
    for (const block of data.blocks ?? []) {
      for (const paragraph of block.paragraphs) {
        for (const line of paragraph.lines) scanLine(line, boxes);
      }
    }
    emit?.({ task, modelId, status: 'ready', progress: 100 });
  } finally {
    await worker.terminate();
  }
}

export async function runPiiScan(input: ImageInput, options: ScanOptions = {}, emit?: Progress): Promise<PiiScanResult> {
  const start = performance.now();
  const boxes: PiiDetectionBox[] = [], modelIds: string[] = [];
  let backend: PiiScanResult['backend'] = 'wasm';
  // Decode EXIF orientation once, in the same coordinate space as the canvas.
  const image = await toRawImage(input);
  if (options.vision !== false) {
    const vision = await getPipeline('pii-vision', options, emit);
    modelIds.push(vision.modelId);
    backend = vision.backend;
    const results = await vision.pipe(image, { threshold: 0.5, percentage: false });
    for (const { label, score, box } of results) {
      if (!/^person$/i.test(label) || score < 0.5) continue;
      const x = Math.max(0, Math.floor(box.xmin)), y = Math.max(0, Math.floor(box.ymin));
      const width = Math.min(image.width, Math.ceil(box.xmax)) - x;
      const height = Math.min(image.height, Math.ceil(box.ymax)) - y;
      if (!(width > 0 && height > 0)) continue;
      boxes.push({ id: 'vision-' + boxes.length, source: 'vision', label: 'Person', kind: 'person',
        redactedPreview: 'Person', confidence: score, x, y, width, height });
    }
  }
  if (options.ocr !== false) {
    const { model } = await resolveModel('pii-ocr', options);
    modelIds.push(model.modelId);
    const blob = await image.toBlob('image/png');
    try {
      await recognize(blob, model.modelId, boxes, emit);
    } catch (error) {
      emit?.({ task: 'pii-ocr', modelId: model.modelId, status: 'error', progress: 0, message: 'OCR failed.' });
      throw error;
    }
  }
  return { modelIds, boxes, backend, durationMs: performance.now() - start };
}

export function piiBoxesToRedactionStrokes(
  boxes: readonly PiiDetectionBox[], tool: 'blackout-rect' | 'pixelate-rect', paddingPx = 2,
): RedactionStroke[] {
  const pad = Math.max(0, paddingPx);
  return boxes.map(box => {
    const x = Math.max(0, box.x - pad), y = Math.max(0, box.y - pad);
    const rect = { x, y, width: box.x + box.width + pad - x, height: box.y + box.height + pad - y };
    return tool === 'blackout-rect' ? { tool, rect, fillColor: '#000000' } : { tool, rect, blockSize: 16 };
  });
}
