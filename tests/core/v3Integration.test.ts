import { afterEach, describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { AiDetection } from '../../src/features/inspector/AiDetection';
import { EvidenceGraph } from '../../src/features/inspector/EvidenceGraph';
import { ModelSettings } from '../../src/components/common/AiModelsDrawer';
import { plainEnglishSummary } from '../../src/core/inspector/plainEnglishSummary';
import { loadAiModelPreferences } from '../../src/core/ai/modelRegistry';
import { useAiStore, chosen, customModel, MODEL_PRESETS, validateCustomModelId } from '../../src/store/useAiStore';
import { useWorkspaceStore } from '../../src/store/useWorkspaceStore';
import { aiEngine } from '../../src/workers/aiWorkerClient';
import type { AiDetectionResult, ProvenanceGraphReport } from '../../src/types/v3';

const ai: AiDetectionResult = {
  aiProbability: .86, verdict: 'likely-ai', modelId: 'example/model', durationMs: 210, backend: 'wasm',
  classifierScores: [], deterministicSignals: [], caveats: ['HDR may affect the result.'],
};
const initial = useAiStore.getState();
const workspace = useWorkspaceStore.getState();
afterEach(() => {
  useWorkspaceStore.setState(workspace);
  useAiStore.setState(initial);
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('Local AI integration', () => {
  it('renders all model tasks and persists preset and validated custom choices without inference', () => {
    const storage = new Map<string,string>();
    vi.stubGlobal('localStorage', { setItem: (k: string,v: string) => storage.set(k,v), getItem: (k: string) => storage.get(k) });
    const run = vi.spyOn(aiEngine, 'runAiDetection');
    useAiStore.setState({ refresh: async () => {} });
    const html = renderToStaticMarkup(createElement(ModelSettings));
    for (const model of MODEL_PRESETS) expect(html).toContain(model.name);
    const task = 'ai-detect';
    const active = () => chosen(loadAiModelPreferences(), task);
    initial.choose(MODEL_PRESETS.find(m => m.id === 'smogy-swin')!);
    expect(active().id).toBe('smogy-swin');
    for (const id of ['../repo','org/a/b','https://example.org/model','repo','x/y.git']) {
      expect(validateCustomModelId(id)).toBe(false);
    }
    expect(validateCustomModelId('example/vision-v2')).toBe(true);
    initial.choose(customModel(task,'example/vision-v2'));
    expect(active().modelId).toBe('example/vision-v2');
    expect(useAiStore.getState().models.some(m => m.modelId === 'example/vision-v2')).toBe(true);
    expect(chosen(useAiStore.getState().modelPreferences, task).id).toBe('custom:example/vision-v2');
    initial.choose(MODEL_PRESETS.find(m => m.task === task && m.isDefault)!);
    expect(active().id).toBe('community-forensics');
    expect(run).not.toHaveBeenCalled();
  });

  it('only requests the checked PII engine and clears boxes on removal', async () => {
    const inspectResult = { metadata: {}, evidence: { aiMarkers: [] } } as unknown as NonNullable<typeof workspace.inspectResult>;
    const originalBuffer = new ArrayBuffer(1);
    const scan = vi.spyOn(aiEngine, 'runPiiScan').mockResolvedValue({
      backend: 'wasm', durationMs: 22, modelIds: ['tesseract-eng-fast'], boxes: [],
    });
    useAiStore.setState({ refresh: async () => {} });
    useWorkspaceStore.setState({ originalBuffer, inspectResult });
    await initial.run('pii', { vision: false, ocr: false });
    expect(scan).not.toHaveBeenCalled();
    await initial.run('pii', { vision: false, ocr: true });
    expect(scan).toHaveBeenCalledWith(originalBuffer, expect.objectContaining({ vision: false, ocr: true }), expect.any(Function));
    expect(useAiStore.getState().piiScanResult?.modelIds).toEqual(['tesseract-eng-fast']);
    useWorkspaceStore.setState({ originalBuffer: null, inspectResult: null });
    expect(useAiStore.getState().piiScanResult).toBeUndefined();
  });

  it('drops late inference and progress after a layer switch', async () => {
    const inspectResult = { metadata: {}, evidence: { aiMarkers: [] } } as unknown as NonNullable<typeof workspace.inspectResult>;
    useWorkspaceStore.setState({ originalBuffer: new ArrayBuffer(1), inspectResult });
    vi.spyOn(aiEngine,'cancel').mockImplementation(() => {});
    vi.spyOn(aiEngine,'runAiDetection').mockImplementation(async (_, __, emit) => {
      await Promise.resolve();
      emit?.({ task: 'ai-detect', status: 'ready', modelId: ai.modelId, progress: 100 });
      return ai;
    });
    const pending = initial.run('ai-detect');
    useWorkspaceStore.setState({ originalBuffer: new ArrayBuffer(2) });
    await pending;
    expect(useAiStore.getState().aiDetectionResult).toBeUndefined();
    expect(useAiStore.getState().downloadProgress).toBeUndefined();
    expect(useAiStore.getState().busy).toBeUndefined();
  });

  it('appends only the optional Local AI Check and leaves recorded facts intact', () => {
    const [m,e,r] = [
      { rawTags: {}, entries: [], format: 'jpeg', fileSizeBytes: 120, binaryChunks: [], device: 'Studio Camera' },
      { aiMarkers: [], filenameLeaks: [] }, { score: 0 },
    ] as unknown as Parameters<typeof plainEnglishSummary>;
    const facts = plainEnglishSummary(m,e,r);
    expect(facts.paragraphs.join(' ')).not.toContain('Local AI Check');
    const checked = plainEnglishSummary(m,e,r,ai);
    expect(checked.verdict).toBe(facts.verdict);
    expect(checked.paragraphs.slice(0,-1)).toEqual(facts.paragraphs);
    expect(checked.paragraphs.at(-1)).toMatch(/Local AI Check.*example\/model.*Likely AI.*86%.*HDR/);
  });

  it.each([[0.30, 'Likely Camera'], [0.52, 'Inconclusive'], [0.65, 'Likely AI-Generated']] as const)(
    'renders the Inspector gauge and both scores at %s', (aiProbability, verdict) => {
      const html = renderToStaticMarkup(createElement(AiDetection, { result: {
        ...ai, aiProbability, globalScore: .71, cropScore: .41, cropSize: 384,
      } }));
      expect(html).toContain('role="meter"');
      expect(html.match(/A 132 132/g)).toHaveLength(3);
      expect(html).toContain(verdict);
      expect(html).toContain('71.0%');
      expect(html).toContain('41.0%');
      expect(html).toContain('384×384');
      expect(html).toContain('CommunityForensics ViT-384');
    });

  it('renders mixed confidence evidence and an offline SVG pin with a GPS-free fallback', () => {
    const report: ProvenanceGraphReport = {
      nodes: [
        { id: 'image', kind: 'image', label: 'Image', sublabel: '', confidence: 'verified', details: ['demo'], x: 500, y: 300 },
        { id: 'platform', kind: 'platform', label: 'Platform', sublabel: '', confidence: 'inferred', details: [], x: 160, y: 505 },
      ],
      edges: [{ id: 'link', source: 'image', target: 'platform', style: 'dashed', label: 'Possible sharing' }],
      summaryNotes: [],
      journey: [
        { step: 1, stage: 'capture', title: 'Recorded capture', actor: 'Camera', medium: 'EXIF', confidence: 'verified', evidence: ['Lens'] },
        { step: 2, stage: 'reencode', title: 'Re-encode', actor: 'Skia', medium: 'JPEG', confidence: 'inferred', evidence: ['DQT'] },
      ],
      mapPin: { lat: 20, lng: 70, label: '20°N 70°E', source: 'exif-gps', accuracyNote: 'Approximate' },
    };
    const render = () => renderToStaticMarkup(createElement(EvidenceGraph, { report }));
    const html = render();
    expect(html).toMatch(/Recorded capture.*Verified.*Re-encode.*Inferred/);
    expect(html).toContain('stroke-dasharray');
    expect(html).toContain('cx="250" cy="70"');
    expect(html).toContain('100% offline');
    expect(html).not.toContain('https://');
    report.mapPin = null;
    expect(render()).toContain('No EXIF GPS');
  });
});
