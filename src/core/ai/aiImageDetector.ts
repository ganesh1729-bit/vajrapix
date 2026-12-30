import { nativeCenter, communityInput } from './classifierFrames';
import { COMMUNITY_MODEL_ID } from './modelRegistry';
import { assertionMarkers, signals } from './signals';
import type { InspectResult, ParsedMetadata } from '../../types/metadata';
import type { AiDetectionResult } from '../../types/v3';
import { getPipeline, toRawImage, type ImageInput, type ModelOptions, type Progress } from './runtime';

export interface DetectionOptions extends ModelOptions {
  metadata?: ParsedMetadata;
  markers?: InspectResult['evidence']['aiMarkers'];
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
    if (/\b(real|realism|human|camera|natural|authentic|non[- ]ai|not[- ]ai)\b/.test(text)) camera += score;
    else if (/\b(artificial|ai|deepfake|fake|synthetic|generated)\b/.test(text)) ai += score;
  }
  if (!ai && !camera) caveats.push('No recognized classifier labels. Only metadata contributes to this score.');
  // Unknown label mass stays neutral. Avoid turning a single low score into certainty.
  let aiProbability = 0.5 + (ai - camera) / (2 * Math.max(1, ai + camera));
  if (classifierScores.length === 1 && (ai || camera)) aiProbability = ai || 1 - camera;
  if (deterministicSignals.some(s => s.indicates === 'ai')) aiProbability += (1 - aiProbability) * 0.6;
  if (deterministicSignals.some(s => s.indicates === 'camera')) aiProbability *= 0.9;
  const verdict: AiDetectionResult['verdict'] = aiProbability >= 0.65 ? 'likely-ai'
    : aiProbability <= 0.3 ? 'likely-camera' : 'inconclusive';
  return { aiProbability, verdict, deterministicSignals, classifierScores, caveats };
}

export async function runAiDetection(input: ImageInput, options: DetectionOptions = {}, emit?: Progress): Promise<AiDetectionResult> {
  const start = performance.now();
  const image = await toRawImage(input);
  const { pipe, modelId, backend } = await getPipeline('ai-detect', options, emit);
  const community = modelId === COMMUNITY_MODEL_ID;
  async function classify(frame: typeof image): Promise<AiDetectionResult['classifierScores']> {
    if (!community) return pipe(frame, { top_k: null });
    // Single-logit binary classifier. Softmax over one value would always return 1.
    const pixel_values = await communityInput(frame);
    try {
      const { logits } = await pipe.model({ pixel_values });
      try {
        const logit = Number(logits.data[0]);
        if (logits.data.length !== 1 || !Number.isFinite(logit)) throw new Error('Unexpected ViT output.');
        const score = 1 / (1 + Math.exp(-logit));
        return [{ label: 'AI', score }, { label: 'Camera', score: 1 - score }];
      } finally {
        logits.dispose();
      }
    } finally {
      pixel_values.dispose();
    }
  }

  const global = await classify(image);
  const size = community ? 384 : 224;
  const crop = image.width > 512 && image.height > 512 ? await classify(nativeCenter(image, size)) : undefined;
  // Align by label because the pipeline sorts each pass independently.
  const scores = crop ? global.map(({ label, score }) => ({
    label, score: 0.6 * score + 0.4 * (crop.find(item => item.label === label)?.score ?? score),
  })) : global;
  const result = evaluateDetection(scores, { ...options, markers: assertionMarkers(input, options) });
  const bytes = options.metadata?.fileSizeBytes ?? (input instanceof ArrayBuffer ? input.byteLength : undefined);
  const bitsPerPixel = bytes === undefined ? undefined : bytes * 8 / (image.width * image.height);
  if (bitsPerPixel !== undefined && bitsPerPixel < 0.45) {
    result.caveats.unshift(`Low bitrate (${bitsPerPixel.toFixed(3)} bits/pixel). Heavy compression may erase clues or mimic AI artifacts. Treat the result with caution.`);
  }
  return { ...result, modelId, backend, bitsPerPixel, durationMs: performance.now() - start,
    globalScore: evaluateDetection(global).aiProbability,
    cropScore: crop && evaluateDetection(crop).aiProbability, cropSize: crop && size };
}
