export type RiskLevel = 'safe' | 'caution' | 'high';

export type ImageContainerFormat = 'png' | 'jpeg' | 'webp' | 'unknown';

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
