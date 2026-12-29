import type { RawPixelBuffer } from './image';

export type ForensicMode = 'bitplane' | 'clahe' | 'levels' | 'channel' | 'fft' | 'ela';

export type ColorChannel = 'r' | 'g' | 'b' | 'luminance' | 'chroma-diff';

export interface BitPlaneParams {
  mode: 'bitplane';
  bit: 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;
  channel: 'r' | 'g' | 'b' | 'rgb';
}

export interface ClaheParams {
  mode: 'clahe';
  /** Typical range: 2.0 (gentle) to 40.0 (extreme watermark reveal) */
  clipLimit: number;
  /** Tile grid per axis, e.g., 8 produces an 8x8 tile grid (clamped 2..16) */
  tileGridSize: number;
}

export interface LevelsParams {
  mode: 'levels';
  /** 0..254 — e.g., 250 exposes #FEFEFE watermarks on #FFFFFF backgrounds */
  blackPoint: number;
  /** 1..255 */
  whitePoint: number;
  /** 0.1..5.0 (1.0 = linear) */
  gamma: number;
}

export interface ChannelParams {
  mode: 'channel';
  channel: ColorChannel;
  invert?: boolean;
}

export interface FftParams {
  mode: 'fft';
  channel: 'r' | 'g' | 'b' | 'luminance';
  /** Brightness gain on log-magnitude spectrum (typical: 1.0..3.0) */
  boost: number;
  /** Power-of-2 working dimension cap (default 512 for fast UI response) */
  maxSize?: number;
}

export interface ElaParams {
  mode: 'ela';
  quality: number;
  gain: number;
}

export type ForensicParams =
  | ElaParams
  | BitPlaneParams
  | ClaheParams
  | LevelsParams
  | ChannelParams
  | FftParams;

export interface ForensicResult {
  pixels: RawPixelBuffer;
  mode: ForensicMode;
  durationMs: number;
  note?: string;
}
