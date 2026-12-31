import { evaluateDetection } from './evaluateDetection';
import { binaryScores } from './binaryScores';
import { nativeCenter, communityInput } from './classifierFrames';
import { COMMUNITY_MODEL_ID } from './modelRegistry';
import { assertionMarkers } from './signals';
import type { InspectResult, ParsedMetadata } from '../../types/metadata';
import type { AiDetectionResult } from '../../types/v3';
import { withPipeline, toRawImage, type ImageInput, type ModelOptions, type Progress } from './runtime';

import { disposeTensors, readOutput } from './tensorOutput';

export { evaluateDetection };

export interface DetectionOptions extends ModelOptions {
  metadata?: ParsedMetadata;
  markers?: InspectResult['evidence']['aiMarkers'];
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
          const expected = community ? undefined : Object.keys(labels ?? {}).length || undefined;
          const tensors = Object.values(outputs);
          const logits = outputs.logits ?? (tensors.length === 1 ? tensors[0] : undefined);
          const { values } = await readOutput(logits, 'logits', expected);
          return binaryScores(values, labels);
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
