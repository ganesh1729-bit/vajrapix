export type RiskLevel = 'safe' | 'caution' | 'high';

export type ImageContainerFormat = 'png' | 'jpeg' | 'webp' | 'gif' | 'bmp' | 'unknown';

export type MetadataCategory =
  | 'device'
  | 'location'
  | 'datetime'
  | 'software'
  | 'camera'
  | 'other';

export interface GpsCoordinates {
  latitude: number;
  longitude: number;
  altitude?: number;
  googleMapsUrl: string;
}

export interface ExtractedThumbnail {
  bytes: Uint8Array;
  mimeType: 'image/jpeg';
  sizeBytes: number;
  width?: number;
  height?: number;
}

export interface BinaryChunkInfo {
  type: string;
  offset: number;
  length: number;
  /** True for privacy/ancillary metadata (EXIF, XMP, IPTC, comments, text chunks) */
  isPrivacyMetadata: boolean;
  isValidCrc?: boolean;
  preview?: string;
}

export interface MetadataEntry {
  key: string;
  label: string;
  value: string;
  category: MetadataCategory;
  isSensitive: boolean;
}

export interface ParsedMetadata {
  format: ImageContainerFormat;
  fileSizeBytes: number;
  device?: string;
  software?: string;
  dateTaken?: string;
  gps?: GpsCoordinates;
  thumbnail?: ExtractedThumbnail;
  entries: MetadataEntry[];
  rawTags: Record<string, unknown>;
  binaryChunks: BinaryChunkInfo[];
  /** Count of privacy-relevant metadata entries (excludes basic width/height headers) */
  totalTagCount: number;
}

export interface RiskFinding {
  id: string;
  severity: RiskLevel;
  title: string;
  detail: string;
  category: MetadataCategory | 'thumbnail';
}

export interface PrivacyRiskReport {
  level: RiskLevel;
  /** 0 (clean) to 100 (severe personal info exposure) */
  score: number;
  summary: string;
  findings: RiskFinding[];
}

export interface PixelStats {
  width: number;
  height: number;
  megapixels: number;
  aspectRatio: string;
  hasAlpha: boolean;
  histogram: { r: number[]; g: number[]; b: number[] };
}

export interface BinaryEvidence {
  jpeg?: {
    tables: { id: number; values: number[] }[];
    quality?: number;
    rmse?: number;
    standard?: boolean;
    frame?: string;
    subsampling?: string;
    bitDepth?: number;
    bpp?: number;
    compressionRatio?: number;
  };
  encoder?: string;
  colorProfile?: string;
  auxiliary?: string[];
  trailing?: { offset: number; bytes: number; hex: string; ascii: string; kind: string };
  timezone?: string;
  captureMode?: string;
  filenameLeaks: string[];
  aiMarkers: string[];
  anatomy: { label: string; bytes: number }[];
}

export interface InspectResult {
  metadata: ParsedMetadata;
  risk: PrivacyRiskReport;
  evidence: BinaryEvidence;
  summary?: { verdict: string; paragraphs: string[] };
  sha256: string;
  dimensions?: { width: number; height: number };
  stats?: PixelStats;
  filename: string;
}
