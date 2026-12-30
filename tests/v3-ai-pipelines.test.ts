import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { env } from '@huggingface/transformers';
import { evaluateDetection, runAiDetection } from '../src/core/ai/aiImageDetector';
import { normalizeDepth, runDepthEstimation, sampleRelativeDepth } from '../src/core/ai/depthEstimator';
import { extractPii, piiBoxesToRedactionStrokes, runPiiScan } from '../src/core/ai/piiDetector';
import {
  clearModelCache, disposeAllPipelines, getCapabilities, resolveModel,
} from '../src/core/ai/runtime';
import { redactPixels } from '../src/core/redaction/redactPixels';
import { aiEngine } from '../src/workers/aiWorkerClient';
import { buildEvidence } from '../src/core/metadata/evidence';
import { createMockMetadata } from './fixtures/syntheticImages';

const mocks = vi.hoisted(() => ({
  dispose: vi.fn(), pipeline: vi.fn(), recognize: vi.fn(), terminate: vi.fn(),
  clear: vi.fn(),
}));

vi.mock('@huggingface/transformers', () => ({
  env: {}, LogLevel: { WARNING: 2 },
  Tensor: class {
    constructor(public type: string, public data: Float32Array, public dims: number[]) {}
    dispose() {}
  },
  RawImage: class {
    channels = 4;
    async resize(width: number, height: number) {
      return { width, height, channels: 4, data: new Uint8ClampedArray(width * height * 4) };
    }
    static fromBlob() { return new this(new Uint8ClampedArray(4), 1, 1); }
    constructor(public data: Uint8ClampedArray, public width: number, public height: number) {}
    toBlob() { return new Blob(); }
  },
  pipeline: mocks.pipeline,
}));
vi.mock('tesseract.js', () => ({
  createWorker: async () => ({ recognize: mocks.recognize, terminate: mocks.terminate }),
}));

beforeEach(() => {
  mocks.pipeline.mockImplementation(async (task, _model, options) => {
    options.progress_callback({ status: 'progress_total', progress: 50, loaded: 10, total: 20 });
    return Object.assign(async () => {
      if (task === 'depth-estimation') return { predicted_depth: { data: [-2, 0, 2, 6] } };
      if (task === 'object-detection') return [
        { label: 'person', score: 0.9, box: { xmin: -1, ymin: 1, xmax: 5, ymax: 4 } },
        { label: 'car', score: 1 },
      ];
      return [{ label: 'AI generated', score: 0.4 }, { label: 'REAL', score: 0.6 }];
    }, { dispose: mocks.dispose, model: async () => ({
      logits: { data: [Math.log(0.4 / 0.6)], dispose: vi.fn() },
    }) });
  });
});

const pixels = { width: 2, height: 2, data: new Uint8ClampedArray(16).fill(255) };
const options = { backend: 'wasm' as const };
afterEach(async () => {
  await disposeAllPipelines();
  vi.unstubAllGlobals();
});

it('resolves the MIT default, backend-specific SMOGY and validated custom models', async () => {
  expect((await resolveModel('ai-detect', options)).model).toMatchObject({
    id: 'community-forensics', license: 'MIT', isDefault: true, isCommercialSafe: true,
    modelId: 'onnx-community/CommunityForensics-DeepfakeDet-ViT-ONNX',
  });
  const preferences = { selectedPresetIds: { 'ai-detect': 'smogy-swin' }, customOverrides: {} };
  expect((await resolveModel('ai-detect', { ...options, preferences })).model)
    .toMatchObject({ id: 'smogy-swin', dtype: 'q8', approxSizeMb: 93 });
  const custom = (modelId: string) => resolveModel('ai-detect', { ...options, preferences: {
    ...preferences, customOverrides: { 'ai-detect': { task: 'ai-detect', modelId } },
  } });
  expect((await custom('owner/custom')).model.modelId).toBe('owner/custom');
  await expect(custom('../untrusted')).rejects.toThrow(/owner/);
});

it('converts a single logit, blends full frame and native 384px pixels, and warns below 0.45 bpp', async () => {
  const model = vi.fn().mockResolvedValueOnce({ logits: { data: [Math.log(4)], dispose: vi.fn() } })
    .mockResolvedValueOnce({ logits: { data: [-Math.log(4)], dispose: vi.fn() } });
  mocks.pipeline.mockResolvedValueOnce({ model, dispose: mocks.dispose });
  const width = 800, height = 640;
  const data = new Uint8ClampedArray(width * height * 4);
  data[((height - 384) / 2 * width + (width - 384) / 2) * 4] = 255;
  const result = await runAiDetection({ width, height, data }, { ...options, metadata: {
    fileSizeBytes: 25600, format: 'jpeg', entries: [], rawTags: {}, totalTagCount: 0, binaryChunks: [],
  } });
  expect(model).toHaveBeenCalledTimes(2);
  const crop = model.mock.calls[1]![0].pixel_values;
  expect(crop.dims).toEqual([1,3,384,384]);
  expect(crop.data[0]).toBeCloseTo((1 - 0.48145466) / 0.26862954);
  expect(crop.data[1]).toBeCloseTo(-0.48145466 / 0.26862954);
  expect(result.globalScore).toBeCloseTo(0.8);
  expect(result.cropScore).toBeCloseTo(0.2);
  expect(result.aiProbability).toBeCloseTo(0.56);
  expect(result.bitsPerPixel).toBeCloseTo(0.4);
  expect(result.caveats.join(' ')).toContain('Low bitrate');
});

it('aligns reversed face labels across 224px passes and skips a crop at 512px', async () => {
  const classifier = vi.fn().mockResolvedValueOnce([{ label: 'Realism', score: .6 }, { label: 'Deepfake', score: .4 }])
    .mockResolvedValueOnce([{ label: 'Deepfake', score: .9 }, { label: 'Realism', score: .1 }])
    .mockResolvedValueOnce([{ label: 'Deepfake', score: .65 }, { label: 'Realism', score: .35 }]);
  mocks.pipeline.mockResolvedValueOnce(Object.assign(classifier, { dispose: mocks.dispose }));
  const prefs = { selectedPresetIds: { 'ai-detect': 'deepfake-face-v2' }, customOverrides: {} };
  const scan = (width: number) => runAiDetection({ width, height: 640, data: new Uint8ClampedArray(width * 640 * 4) },
    { ...options, preferences: prefs, metadata: { fileSizeBytes: width * 36, format: 'jpeg',
      entries: [], rawTags: {}, totalTagCount: 0, binaryChunks: [] } });
  const both = await scan(640);
  expect(both.aiProbability).toBeCloseTo(.6);
  expect(both.cropSize).toBe(224);
  expect(classifier.mock.calls[1]![0]).toMatchObject({ width: 224, height: 224 });
  expect(both.caveats.join(' ')).not.toContain('Low bitrate');
  const small = await scan(512);
  expect(small.cropScore).toBeUndefined();
  expect(small.verdict).toBe('likely-ai');
  expect(classifier).toHaveBeenCalledTimes(3);
});

it('requires shader-f16 and survives an adapter rejection', async () => {
  const requestAdapter = vi.fn().mockRejectedValueOnce(new Error())
    .mockResolvedValueOnce({ features: new Set() })
    .mockResolvedValueOnce({ features: new Set(['shader-f16']) });
  vi.stubGlobal('navigator', { gpu: { requestAdapter } });
  expect((await getCapabilities()).backend).toBe('wasm');
  expect((await getCapabilities()).backend).toBe('wasm');
  expect((await getCapabilities()).backend).toBe('webgpu');
});

it('retries failed GPU initialization once with the WASM model precision', async () => {
  vi.stubGlobal('navigator', { gpu: { requestAdapter: async () => ({ features: new Set(['shader-f16']) }) } });
  mocks.pipeline.mockRejectedValueOnce(new Error('GPU unavailable'));
  expect((await runDepthEstimation(pixels)).backend).toBe('wasm');
  expect((await runDepthEstimation(pixels)).backend).toBe('wasm');
  expect(mocks.pipeline.mock.calls.map(call => [call[2].device, call[2].dtype]))
    .toEqual([['webgpu', 'fp16'], ['wasm', 'q8']]);
});

it('permits only bodyless trusted model requests', async () => {
  const fetch = vi.fn().mockResolvedValue(new Response());
  vi.stubGlobal('fetch', fetch);
  const url = 'https://huggingface.co/owner/model/resolve/main/config.json';
  await env.fetch(url);
  await env.fetch(url, { method: 'HEAD' });
  for (const method of ['POST', 'PUT', 'DELETE']) await expect(env.fetch(url, { method })).rejects.toThrow();
  await expect(env.fetch(url, { body: 'photo' })).rejects.toThrow();
  await expect(env.fetch('https://huggingface.co.example.org')).rejects.toThrow();
  await expect(env.fetch('http://huggingface.co')).rejects.toThrow();
  expect(fetch).toHaveBeenCalledTimes(2);
});

it('streams aggregate progress, reuses the classifier and disposes before deletion', async () => {
  const progress = vi.fn();
  const result = await runAiDetection(pixels, options, progress);
  expect(progress).toHaveBeenCalledWith(expect.objectContaining({ loadedBytes: 10, totalBytes: 20 }));
  expect(result.aiProbability).toBeCloseTo(0.4);
  for (const marker of ['C2PA trainedAlgorithmicMedia', 'Stable Diffusion parameters', 'prompt: sample']) {
    const boosted = await runAiDetection(pixels, { ...options, markers: [marker] });
    expect(boosted.verdict).toBe('likely-ai');
    expect(boosted.deterministicSignals[0]?.indicates).toBe('ai');
    expect(boosted.caveats.join(' ')).toMatch(/HDR.*JPEG/);
  }
  expect(mocks.pipeline).toHaveBeenCalledTimes(1);
  vi.stubGlobal('caches', { open: async () => ({
    keys: async () => [new Request('https://huggingface.co/' + result.modelId + '/resolve/main/config.json')],
    delete: mocks.clear.mockResolvedValue(true),
  }) });
  await clearModelCache('ai-detect', options);
  expect(mocks.dispose).toHaveBeenCalledBefore(mocks.clear);
});

it('reads source-type declarations from binary chunks and reports conflicting EXIF', async () => {
  const bytes = new TextEncoder().encode('12345678http://cv.iptc.org/newscodes/digitalsourcetype/trainedAlgorithmicMedia');
  const result = await runAiDetection(bytes.buffer, { ...options, metadata: {
    fileSizeBytes: bytes.length, format: 'png', entries: [], rawTags: {}, totalTagCount: 1,
    device: 'Camera', binaryChunks: [{ type: 'caBX', offset: 0, length: bytes.length - 8, isPrivacyMetadata: true }],
  } });
  expect(result.deterministicSignals.map(s => s.indicates)).toEqual(['ai', 'camera']);
});

it('keeps unknown labels and generic provenance neutral', () => {
  const score = (label: string) => evaluateDetection([{ label, score: 0.9 }], { markers: ['C2PA container'] });
  for (const label of ['artificial', 'ai', 'fake', 'synthetic', 'generated']) expect(score(label).verdict).toBe('likely-ai');
  for (const label of ['human', 'real', 'camera', 'non_ai']) expect(score(label).verdict).toBe('likely-camera');
  expect(score('LABEL_0').aiProbability).toBe(0.5);
});

it('ignores generator names in descriptive fields while retaining software evidence', () => {
  const scores = [{ label: 'fake', score: 0.2 }, { label: 'real', score: 0.8 }];
  const metadata = createMockMetadata({
    entries: [{ key: 'Title', label: 'Title', category: 'other', value: 'Firefly at dusk', isSensitive: false }],
    rawTags: { Description: 'Illustration about Stable Diffusion' },
    binaryChunks: [{ type: 'tEXt', offset: 0, length: 20, isPrivacyMetadata: true,
      preview: 'Description: Midjourney and ComfyUI' }],
  });
  const markers = buildEvidence(new ArrayBuffer(20), 'insect.png', metadata).aiMarkers;
  const result = evaluateDetection(scores, { metadata, markers });
  expect(result.aiProbability).toBeCloseTo(0.2);
  expect(result.verdict).toBe('likely-camera');
  metadata.software = 'Adobe Firefly';
  expect(evaluateDetection(scores, { metadata }).verdict).toBe('likely-ai');
});

it('normalizes relative depth and samples a clipped disk in source pixels', async () => {
  const result = await runDepthEstimation(pixels, options);
  expect([...result.normalizedDepth]).toEqual([0, 0.25, 0.5, 1]);
  expect(result.heatmapRgba).toHaveLength(16);
  expect(result.heatmapRgba[15]).toBe(255);
  expect(sampleRelativeDepth(result, 1, 1, 0)).toBe(1);
  expect(sampleRelativeDepth(result, 0, 0, 1)).toBeCloseTo(0.25);
  expect(normalizeDepth([2, 2], 2, 1).normalizedDepth).toEqual(new Float32Array(2));
});

it('masks contact details without returning the OCR text', () => {
  const text = '+91 98765 43210, 9876543210, +33123456789, (415) 555-1234, +44 20 7946 0958, ' +
    'user@domain.com https://example.org/private 192.168.1.1';
  const hits = extractPii(text);
  expect(hits.map(h => h.kind)).toEqual([...Array(5).fill('phone'), 'email', 'url', 'ip-address']);
  expect(hits[0]?.redactedPreview).toBe('+91 ••••••3210');
  expect(hits[5]?.redactedPreview).toBe('u•••@•••');
  expect(JSON.stringify(hits)).not.toMatch(/98765|private|user@/);
});

it('hides nested IP and phone matches in email previews', () => {
  const hits = extractPii('alice@192.168.1.1.example.org bob@9876543210.org');
  expect(hits.map(hit => hit.redactedPreview)).toEqual(['a•••@•••', 'b•••@•••']);
});

it('clips people, unions OCR words and blackens selected pixels', async () => {
  const words = ['Call', '+91', '9876543210'].map((text, x) => ({
    text, bbox: { x0: x, y0: 0, x1: x + 1, y1: 1 },
  }));
  const lines = [{ words, confidence: 95 }];
  mocks.recognize.mockResolvedValueOnce({ data: { blocks: [{ paragraphs: [{ lines }] }] } });
  const source = { width: 3, height: 2, data: new Uint8ClampedArray(24).fill(255) };
  const { boxes } = await runPiiScan(source, options);
  expect(mocks.recognize).toHaveBeenCalledWith(expect.any(Blob), {}, { blocks: true });
  expect(mocks.terminate).toHaveBeenCalledOnce();
  expect(boxes).toMatchObject([
    { kind: 'person', width: 3, height: 1 }, { kind: 'phone', x: 1, width: 2, confidence: 0.95 },
  ]);
  const strokes = piiBoxesToRedactionStrokes(boxes, 'blackout-rect', 0);
  const result = redactPixels(source, strokes);
  expect(result.report).toMatchObject({ irreversible: true, redactedPixels: 5 });
  expect([...result.pixels.data.slice(0, 8)]).toEqual([255, 255, 255, 255, 0, 0, 0, 255]);
  expect(redactPixels(source, piiBoxesToRedactionStrokes(boxes, 'pixelate-rect')).report.irreversible).toBe(false);
});

it('terminates OCR on failure', async () => {
  mocks.recognize.mockRejectedValueOnce(new Error('OCR failed'));
  await expect(runPiiScan(new ArrayBuffer(2), { vision: false })).rejects.toThrow('OCR failed');
  expect(mocks.terminate).toHaveBeenCalledOnce();
});

it('cancels outstanding RPCs without detaching workspace pixels', async () => {
  const terminate = vi.fn();
  vi.stubGlobal('Worker', class extends EventTarget {
    postMessage() {}
    terminate = terminate;
  });
  const pending = aiEngine.runDepthEstimation(pixels);
  aiEngine.cancel();
  await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
  expect(terminate).toHaveBeenCalledOnce();
  expect(pixels.data.byteLength).toBe(16);
});
