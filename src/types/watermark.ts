import type { RawPixelBuffer } from './image';

export type VisibleWatermarkPosition =
  | 'tiled'
  | 'top' | 'left' | 'right' | 'bottom'
  | 'center'
  | 'top-left'
  | 'top-right'
  | 'bottom-left'
  | 'bottom-right';

export interface VisibleWatermarkOpts {
  text: string;
  /** 0.05 to 1.0 */
  opacity: number;
  fontSize: number;
  color: string;
  angleDeg: number;
  position: VisibleWatermarkPosition;
  tileGapX?: number;
  tileGapY?: number;
  fontFamily?: string;
  fontWeight?: number;
  outline?: boolean;
  logo?: RawPixelBuffer;
  scale?: number;
  margin?: number;
  stagger?: boolean;
}

export interface LsbEncodeOpts {
  message: string;
  /** If provided, encrypts hidden message with AES-256-GCM before embedding */
  passphrase?: string;
  /** 1 = maximum invisibility; 2 = 2x capacity with tiny ±3 RGB shift */
  bitsPerChannel?: 1 | 2;
}

export interface LsbCapacityInfo {
  maxBytes: number;
  usableCharsEstimate: number;
  overheadBytes: number;
  opaquePixelCount: number;
}

export interface LsbEncodeResult {
  pixels: RawPixelBuffer;
  payloadBytes: number;
  capacityBytes: number;
  utilizationPercent: number;
  isEncrypted: boolean;
  bitsPerChannel: 1 | 2;
}

export interface LsbDecodeResult {
  found: boolean;
  isEncrypted: boolean;
  requiresPassphrase?: boolean;
  message?: string;
  error?: string;
  bitsPerChannel?: 1 | 2;
  payloadBytes?: number;
}

export type VisibleWatermarkOptions = VisibleWatermarkOpts;
