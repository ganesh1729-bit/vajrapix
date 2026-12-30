import type { ExportFormat, ImageDimensions, ResizeOptions } from './image';

export type CompressFormat = ExportFormat | 'image/avif';

interface CompressSettings extends Pick<ResizeOptions, 'maxWidth' | 'maxHeight'> {
  format: CompressFormat;
  stripMetadata: boolean;
}

/** Quality is normalized to 0–1. Target size is measured in bytes. */
export type CompressOptions = CompressSettings & (
  | { mode: 'quality'; quality: number; targetBytes?: number }
  | { mode: 'target-size'; quality?: number; targetBytes: number }
);

export interface CompressResult extends ImageDimensions {
  bytes: ArrayBuffer;
  mimeType: CompressFormat;
  originalBytes: number;
  compressedBytes: number;
  savingsPercent: number;
  /** Null when the encoder has no quality control. */
  achievedQuality: number | null;
  /** Null in quality mode. */
  hitTarget: boolean | null;
  note?: string;
}

export type PolyglotCoverMode = 'blur' | 'branded-card' | 'custom';

/** Cover text is visible before unlocking the vault. */
export interface BrandedCoverOptions extends ImageDimensions {
  subtitle?: string;
  badgeText?: string;
  fingerprintHint?: string;
}

export type BatchTaskKind = 'sanitize' | 'compress' | 'convert' | 'lock-vj';

export interface BatchFileEntry {
  id: string;
  filename: string;
  mimeType: string;
  bytes: ArrayBuffer;
}

export type BatchInput = BatchFileEntry | {
  id: string;
  filename: string;
  originalBytes: number;
  readError: string;
};

interface BatchItemBase {
  id: string;
  inputName: string;
  originalBytes: number;
}

export type BatchItemResult = BatchItemBase & (
  | { ok: true; outputName: string; bytes: ArrayBuffer; outputBytes: number; error?: never }
  | { ok: false; outputName?: string; bytes?: never; outputBytes: 0; error: string }
);

export interface BatchProgress {
  total: number;
  /** Includes both successful and failed items. */
  completed: number;
  currentId?: string;
  currentFilename?: string;
}

export interface BatchRunResult {
  items: BatchItemResult[];
  zipBytes: ArrayBuffer | null;
  totalInputBytes: number;
  /** Sum of successful outputs before ZIP packaging. */
  totalOutputBytes: number;
  succeeded: number;
  failed: number;
}

interface ImagePoint {
  x: number;
  y: number;
}

interface Brush {
  points: ImagePoint[];
  radius: number;
}

interface Rectangle {
  rect: ImagePoint & ImageDimensions;
}

/** All coordinates and lengths use source pixels with a top-left origin. */
export type RedactionStroke =
  | (Rectangle & { tool: 'blackout-rect'; fillColor: string })
  | (Rectangle & { tool: 'pixelate-rect'; blockSize: number })
  | (Brush & { tool: 'blackout-brush'; fillColor: string })
  | (Brush & { tool: 'pixelate-brush'; blockSize: number });

export type RedactionTool = RedactionStroke['tool'];

export interface RedactionReport {
  appliedCount: number;
  /** Count each affected pixel once even when strokes overlap. */
  redactedPixels: number;
  coveragePercent: number;
  /** Only opaque blackout guarantees irreversible removal. */
  irreversible: boolean;
}

/** Null denotes an unavailable reading or estimate. */
export interface OpticalMetadataReport {
  focalLengthMm: number | null;
  focalLength35mm: number | null;
  digitalZoomRatio: number | null;
  lensModel: string | null;
  /** Lens f-number. */
  aperture: number | null;
  /** Exposure in seconds. */
  exposureTime: number | null;
  iso: number | null;
  estimatedCropFactor: number | null;
  hasEmbeddedDepthMap: boolean;
  depthMapSource: 'gdepth-xmp' | 'apple-portrait-mpf' | 'none';
  notes: string[];
}

export type DistanceReferencePreset =
  | 'adult-person'
  | 'doorway'
  | 'sedan-height'
  | 'license-plate'
  | 'a4-page'
  | 'custom';

export interface DistanceEstimateInput {
  focalLength35mm: number;
  imageHeightPx: number;
  subjectHeightPx: number;
  realHeightMeters: number;
}

export interface DistanceEstimateResult {
  distanceMeters: number;
  distanceFeet: number;
  /** Vertical field of view. */
  fieldOfViewDeg: number;
  assumptions: string[];
  confidence: 'high' | 'medium' | 'low';
}
