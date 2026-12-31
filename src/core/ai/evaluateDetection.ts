import { signals } from './signals';
import type { DetectionOptions } from './aiImageDetector';
import type { AiDetectionResult } from '../../types/v3';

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

