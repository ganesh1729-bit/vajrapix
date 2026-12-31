import type { ImageDimensions } from './image';

export type GraphNodeKind =
  | 'image' | 'device' | 'optics' | 'location' | 'timeline'
  | 'format' | 'dimensions' | 'metadata' | 'encoding' | 'platform' | 'leak' | 'ai';

export interface ProvenanceGraphNode {
  id: string;
  kind: GraphNodeKind;
  label: string;
  sublabel: string;
  severity?: 'info' | 'warn' | 'high';
  confidence: 'verified' | 'inferred';
  details: string[];
  x: number;
  y: number;
}

export interface ProvenanceGraphEdge {
  id: string;
  source: string;
  target: string;
  label: string;
  style: 'solid' | 'dashed';
}

export interface FileJourneyHop {
  step: number;
  stage: 'capture' | 'edit' | 'reencode' | 'share-inferred' | 'current';
  title: string;
  actor: string;
  medium: string;
  timestamp?: string;
  confidence: 'verified' | 'inferred';
  evidence: string[];
}

export interface OfflineMapPin {
  lat: number;
  lng: number;
  label: string;
  source: 'exif-gps' | 'ai-estimate';
  accuracyNote: string;
  regionHint?: string;
  timezoneHint?: string;
}

export interface ProvenanceGraphReport {
  nodes: ProvenanceGraphNode[];
  edges: ProvenanceGraphEdge[];
  journey: FileJourneyHop[];
  mapPin: OfflineMapPin | null;
  summaryNotes: string[];
}

export type AiTaskId = 'ai-detect' | 'depth' | 'pii-vision' | 'pii-ocr';
export type AiBackend = 'webgpu' | 'wasm';

export interface ModelPreset {
  id: string;
  task: AiTaskId;
  name: string;
  modelId: string;
  pipelineTask: 'image-classification' | 'depth-estimation' | 'object-detection' | 'ocr';
  dtype: string;
  wasmDtype?: string;
  /** Estimated download for the preferred backend. Zero means unknown. */
  approxSizeMb: number;
  wasmSizeMb?: number;
  license: string;
  isCommercialSafe: boolean;
  isDefault: boolean;
  focus?: string;
  speedTier: 'fast' | 'balanced' | 'heavy';
  description: string;
  bestFor: string;
  tradeoffs: string;
}

export interface CustomModelOverride {
  task: AiTaskId;
  modelId: string;
  dtype?: string;
  label?: string;
}

export interface AiModelPreferences {
  selectedPresetIds: Partial<Record<AiTaskId, string>>;
  customOverrides: Partial<Record<AiTaskId, CustomModelOverride>>;
}

export interface ModelDownloadProgress {
  task: AiTaskId;
  modelId: string;
  status: 'idle' | 'downloading' | 'loading' | 'ready' | 'error';
  /** Percentage from 0 to 100. */
  progress: number;
  loadedBytes?: number;
  totalBytes?: number;
  message?: string;
}

export interface ModelCacheEntry {
  task: AiTaskId;
  presetId: string;
  modelId: string;
  cached: boolean;
  hasWeights?: boolean;
  approxSizeMb: number;
  backend?: AiBackend;
}

interface AiResult {
  modelId: string;
  backend: AiBackend;
  durationMs: number;
}

export interface AiDetectionResult extends AiResult {
  /** Probability from 0 to 1. */
  aiProbability: number;
  globalScore?: number;
  cropScore?: number;
  cropSize?: number;
  bitsPerPixel?: number;
  verdict: 'likely-ai' | 'inconclusive' | 'likely-camera';
  deterministicSignals: Array<{
    label: string;
    indicates: 'ai' | 'camera' | 'neutral';
    detail: string;
  }>;
  classifierScores: Array<{ label: string; score: number }>;
  caveats: string[];
}

export interface AiDepthResult extends AiResult, ImageDimensions {
  normalizedDepth: Float32Array;
  heatmapRgba: Uint8ClampedArray;
  minDepth: number;
  maxDepth: number;
}

export type PiiKind = 'person' | 'face' | 'phone' | 'email' | 'url' | 'id-number' | 'ip-address';

/** Coordinates use source pixels with a top-left origin. */
export interface PiiDetectionBox extends ImageDimensions {
  id: string;
  kind: PiiKind;
  label: string;
  redactedPreview: string;
  confidence: number;
  source: 'vision' | 'ocr';
  x: number;
  y: number;
}

export interface PiiScanResult {
  modelIds: string[];
  backend: AiBackend;
  boxes: PiiDetectionBox[];
  durationMs: number;
}
