import { nativeCenter, communityInput } from './classifierFrames';
import { COMMUNITY_MODEL_ID } from './modelRegistry';
import { assertionMarkers, signals } from './signals';
import type { InspectResult, ParsedMetadata } from '../../types/metadata';
import type { AiDetectionResult } from '../../types/v3';
import { withPipeline, toRawImage, type ImageInput, type ModelOptions, type Progress } from './runtime';

import { disposeTensors, readOutput } from './tensorOutput';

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
  const { modelId, backend, global, crop, size } = await withPipeline('ai-detect', options, emit, async context => {
    const { pipe, modelId, backend } = context;
    const community = modelId === COMMUNITY_MODEL_ID;
    async function classify(frame: typeof image): Promise<AiDetectionResult['classifierScores']> {
      const inputs = community ? { pixel_values: await communityInput(frame) } : await pipe.processor([frame]);
      try {
        const outputs = await pipe.model({ pixel_values: inputs.pixel_values });
        try {
          const labels = (pipe.model.config as { id2label?: Record<number, string> })?.id2label;
          const count = community ? 1 : Object.keys(labels ?? {}).length || undefined;
          const { values } = await readOutput(outputs.logits, 'logits', count);
          if (community) {
            const score = 1 / (1 + Math.exp(-values[0]!));
            return [{ label: 'AI', score }, { label: 'Camera', score: 1 - score }];
          }
          if (values.length < 2) throw new Error('Expected multiple class logits');
          let max = -Infinity;
          for (const value of values) max = Math.max(max, value);
          const weights = Array.from(values, value => Math.exp(value - max));
          const total = weights.reduce((sum, w) => sum + w, 0);
          return weights.map((weight, i) => ({ label: labels?.[i] ?? 'LABEL_' + i, score: weight / total }))
            .sort((a, b) => b.score - a.score);
        } finally {
          disposeTensors(outputs);
        }
      } finally {
        disposeTensors(inputs);
      }
    }
    const global = await classify(image);
    const size = community ? 384 : 224;
    const crop = image.width > 512 && image.height > 512 ? await classify(nativeCenter(image, size)) : undefined;
    return { global, crop, size, modelId, backend };
  });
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
