import type { InspectResult, ParsedMetadata } from '../../types/metadata';
import type { AiDetectionResult } from '../../types/v3';
import { getPipeline, toRawImage, type ImageInput, type ModelOptions, type Progress } from './runtime';

export interface DetectionOptions extends ModelOptions {
  metadata?: ParsedMetadata;
  markers?: InspectResult['evidence']['aiMarkers'];
}

// Inspector previews identify the container only. Look for IPTC source-type
// declarations inside its binary payload without claiming signature verification.
function assertionMarkers(input: ImageInput, { metadata, markers = [] }: DetectionOptions) {
  if (!(input instanceof ArrayBuffer) || !metadata) return markers;
  const bytes = new Uint8Array(input);
  const decoder = new TextDecoder('latin1');
  for (const { type, offset, length } of metadata.binaryChunks) {
    if (!['APP11', 'caBX', 'C2PA'].includes(type)) continue;
    const start = offset + (type === 'APP11' ? 4 : 8);
    const end = Math.min(start + length, bytes.length);
    for (let i = start; i < end; i += 65536) {
      const text = decoder.decode(bytes.subarray(i, Math.min(i + 65536 + 64, end)));
      if (/digitalSourceType\/(?:compositeWith)?trainedAlgorithmicMedia/i.test(text)) {
        return [...markers, 'C2PA trainedAlgorithmicMedia'];
      }
    }
  }
  return markers;
}

function signals({ metadata, markers = [] }: DetectionOptions) {
  const found: AiDetectionResult['deterministicSignals'] = [];
  const fields = [
    ...markers, metadata?.software ?? '',
    ...metadata?.entries.map(e => e.key + ': ' + e.value) ?? [],
    ...metadata?.binaryChunks.map(c => c.type + ' ' + (c.preview ?? '')) ?? [],
    ...Object.entries(metadata?.rawTags ?? {}).map(([k, v]) => k + ': ' + (typeof v === 'string' ? v : '')),
  ];
  const has = (pattern: RegExp) => fields.some(field => pattern.test(field));
  if (has(/trainedAlgorithmicMedia|compositeWithTrainedAlgorithmicMedia|c2pa.{0,40}\bai[- ]generated\b/i)) {
    found.push({ label: 'C2PA / IPTC AI assertion', indicates: 'ai', detail: 'Declared AI generation or compositing. Signature unverified.' });
  } else if (has(/\bc2pa\b|\bcaBX\b|jumbf/i)) {
    found.push({ label: 'C2PA container', indicates: 'neutral', detail: 'Presence alone does not identify AI generation.' });
  }
  if (has(/stable diffusion|comfyui|negative prompt:|^(?:(?:iTXt|tEXt|zTXt) )?(?:parameters|prompt|workflow)(?:[:\0=]|$)/i)) {
    found.push({ label: 'Stable Diffusion / ComfyUI', indicates: 'ai', detail: 'Generation parameters or a prompt/workflow field is present.' });
  }
  if (has(/midjourney|dall[- ]?e\b|firefly|novelai/i)) {
    found.push({ label: 'Generator trace', indicates: 'ai', detail: 'Metadata names a generative image tool.' });
  }
  if (metadata?.device || metadata?.entries.some(e => e.category === 'camera' || e.category === 'device')) {
    found.push({ label: 'Camera EXIF', indicates: 'camera', detail: 'Device or capture settings are present.' });
  }
  return found;
}

export function evaluateDetection(classifierScores: AiDetectionResult['classifierScores'], options: DetectionOptions = {}) {
  const deterministicSignals = signals(options);
  const caveats = [
    'HDR smartphone processing, heavy JPEG compression and social-media resizing can cause false positives.',
    'Metadata can be edited or removed. This heuristic score cannot prove origin or distinguish partial edits.',
  ];
  let ai = 0, camera = 0;
  for (const { label, score } of classifierScores) {
    if (!Number.isFinite(score) || score < 0 || score > 1) continue;
    const text = label.toLowerCase().replaceAll('_', ' ');
    if (/\b(real|human|camera|natural|authentic|non[- ]ai|not[- ]ai)\b/.test(text)) camera += score;
    else if (/\b(artificial|ai|fake|synthetic|generated)\b/.test(text)) ai += score;
  }
  if (!ai && !camera) caveats.push('No recognized classifier labels. Only metadata contributes to this score.');
  // Unknown label mass stays neutral. Avoid turning a single low score into certainty.
  let aiProbability = 0.5 + (ai - camera) / (2 * Math.max(1, ai + camera));
  if (classifierScores.length === 1 && (ai || camera)) aiProbability = ai || 1 - camera;
  if (deterministicSignals.some(s => s.indicates === 'ai')) aiProbability += (1 - aiProbability) * 0.6;
  if (deterministicSignals.some(s => s.indicates === 'camera')) aiProbability *= 0.9;
  const verdict: AiDetectionResult['verdict'] = aiProbability >= 0.7 ? 'likely-ai'
    : aiProbability <= 0.3 ? 'likely-camera' : 'inconclusive';
  return { aiProbability, verdict, deterministicSignals, classifierScores, caveats };
}

export async function runAiDetection(input: ImageInput, options: DetectionOptions = {}, emit?: Progress): Promise<AiDetectionResult> {
  const start = performance.now();
  const image = await toRawImage(input);
  const { pipe, modelId, backend } = await getPipeline('ai-detect', options, emit);
  const scores = await pipe(image, { top_k: null });
  const result = evaluateDetection(scores, { ...options, markers: assertionMarkers(input, options) });
  return { ...result, modelId, backend, durationMs: performance.now() - start };
}
