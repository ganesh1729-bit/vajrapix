export type ActiveTab = 'inspector' | 'sanitizer' | 'forensics' | 'watermark' | 'convert' | 'vault';

export type ExportFormat = 'image/png' | 'image/jpeg' | 'image/webp';

export interface ImageDimensions {
  width: number;
  height: number;
}

/**
 * Structurally compatible with browser ImageData, while remaining
 * constructible in pure Node/Vitest environments without DOM polyfills.
 */
export interface RawPixelBuffer {
  data: Uint8ClampedArray;
  width: number;
  height: number;
}

export interface ResizeOptions {
  maxWidth?: number;
  maxHeight?: number;
  maintainAspectRatio?: boolean;
}

export interface SanitizeOptions {
  format: ExportFormat;
  /** 0.0 to 1.0 (used for JPEG and WebP; ignored for PNG) */
  quality?: number;
  resize?: ResizeOptions;
  /** Fill color behind transparent pixels when converting PNG/WebP -> JPEG */
  backgroundColor?: string;
}

export type PresetId =
  | 'standard-clean'
  | 'whatsapp-doc'
  | 'email-safe'
  | 'public-social'
  | 'lossless-clean'
  | 'webp-tiny';

export interface PresetConfig {
  id: PresetId;
  name: string;
  tagline: string;
  description: string;
  options: SanitizeOptions;
}

export interface SanitizeResult {
  buffer: ArrayBuffer;
  mimeType: ExportFormat;
  width: number;
  height: number;
  originalBytes: number;
  outputBytes: number;
  savingsPercent: number;
}

export interface CleanProofReport {
  isVerifiedClean: boolean;
  originalTagCount: number;
  remainingTagCount: number;
  removedFields: string[];
  residualWarnings: string[];
  privacySegmentsBefore: number;
  privacySegmentsAfter: number;
}

export interface ConversionOptions extends Omit<SanitizeOptions, 'format'> {
  format: ExportFormat | 'image/x-icon';
  iconSize?: number;
}

export interface ConversionResult extends ImageDimensions {
  buffer: ArrayBuffer;
  mimeType: ConversionOptions['format'];
}
