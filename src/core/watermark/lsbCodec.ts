import type { RawPixelBuffer } from '../../types/image';
import type {
  LsbCapacityInfo,
  LsbDecodeResult,
  LsbEncodeOpts,
  LsbEncodeResult,
} from '../../types/watermark';
import { crc32 } from '../binary/pngChunks';
import {
  decryptPayload,
  encryptPayload,
  InvalidPassphraseError,
} from './payloadCrypto';

/**
 * Binary Frame embedded into opaque pixels' RGB LSBs:
 *   [0..3]   Magic "PVSB" (0x50 0x56 0x53 0x42)
 *   [4]      Version (0x01)
 *   [5]      Flags (bit 0 = encrypted, bit 1 = 2-bit mode)
 *   [6..9]   Payload byte length (uint32 BE)
 *   [10..13] Payload CRC32 checksum (uint32 BE)
 *   [14..]   Payload bytes (UTF-8 text or AES-256-GCM envelope)
 */
const MAGIC = new Uint8Array([0x50, 0x56, 0x53, 0x42]); // "PVSB"
const FRAME_VERSION = 0x01;
const HEADER_BYTES = 14;
const FLAG_ENCRYPTED = 0x01;
const FLAG_TWO_BITS = 0x02;

function countOpaquePixels(data: Uint8ClampedArray): number {
  let count = 0;
  for (let i = 3; i < data.length; i += 4) {
    if (data[i] === 255) count++;
  }
  return count;
}

/**
 * Calculates how many secret bytes fit inside opaque pixels of the image.
 * Skipping translucent pixels (alpha < 255) prevents browser premultiplied-alpha
 * encoding from corrupting hidden bits.
 */
export function calculateLsbCapacity(
  src: RawPixelBuffer,
  bitsPerChannel: 1 | 2 = 1
): LsbCapacityInfo {
  const opaquePixelCount = countOpaquePixels(src.data);
  const totalBits = opaquePixelCount * 3 * bitsPerChannel;
  const totalBytes = Math.floor(totalBits / 8);
  const maxBytes = Math.max(0, totalBytes - HEADER_BYTES);

  return {
    maxBytes,
    usableCharsEstimate: maxBytes,
    overheadBytes: HEADER_BYTES,
    opaquePixelCount,
  };
}

function writeBitsIntoPixels(
  pixels: Uint8ClampedArray,
  frame: Uint8Array,
  bitsPerChannel: 1 | 2
): void {
  const clearMask = bitsPerChannel === 1 ? 0xfe : 0xfc;
  const totalBits = frame.byteLength * 8;
  let bitPos = 0;

  for (let i = 0; i < pixels.length && bitPos < totalBits; i += 4) {
    // Only embed inside fully opaque pixels to preserve alpha transparency cleanly
    if (pixels[i + 3] !== 255) continue;

    for (let ch = 0; ch < 3 && bitPos < totalBits; ch++) {
      let chunk = 0;
      for (let b = 0; b < bitsPerChannel; b++) {
        chunk <<= 1;
        if (bitPos < totalBits) {
          const byteIdx = bitPos >> 3;
          const bitOffset = 7 - (bitPos & 7);
          chunk |= (frame[byteIdx]! >> bitOffset) & 1;
          bitPos++;
        }
      }
      pixels[i + ch] = (pixels[i + ch]! & clearMask) | chunk;
    }
  }
}

function readBytesFromPixels(
  pixels: Uint8ClampedArray,
  byteCount: number,
  bitsPerChannel: 1 | 2
): Uint8Array | null {
  const out = new Uint8Array(byteCount);
  const totalBits = byteCount * 8;
  const extractMask = bitsPerChannel === 1 ? 1 : 3;

  let bitPos = 0;
  let currentByte = 0;
  let bitsInCurrent = 0;
  let outIdx = 0;

  for (let i = 0; i < pixels.length && bitPos < totalBits; i += 4) {
    if (pixels[i + 3] !== 255) continue;

    for (let ch = 0; ch < 3 && bitPos < totalBits; ch++) {
      const val = pixels[i + ch]! & extractMask;
      for (let b = bitsPerChannel - 1; b >= 0 && bitPos < totalBits; b--) {
        currentByte = (currentByte << 1) | ((val >> b) & 1);
        bitsInCurrent++;
        bitPos++;

        if (bitsInCurrent === 8) {
          out[outIdx++] = currentByte;
          currentByte = 0;
          bitsInCurrent = 0;
        }
      }
    }
  }

  return outIdx === byteCount ? out : null;
}

function hasMagicHeader(header: Uint8Array): boolean {
  return (
    header.byteLength >= HEADER_BYTES &&
    header[0] === MAGIC[0] &&
    header[1] === MAGIC[1] &&
    header[2] === MAGIC[2] &&
    header[3] === MAGIC[3] &&
    header[4] === FRAME_VERSION
  );
}

/**
 * Embeds a hidden text message (optionally AES-256-GCM encrypted) into the LSBs
 * of a pixel buffer. Works seamlessly on pure #FFFFFF white PNG images.
 * IMPORTANT: Export result as lossless PNG; JPEG compression destroys LSB bits.
 */
export async function encodeLsbWatermark(
  src: RawPixelBuffer,
  opts: LsbEncodeOpts
): Promise<LsbEncodeResult> {
  if (opts.message.length === 0) {
    throw new Error('Watermark message cannot be empty.');
  }

  const bitsPerChannel: 1 | 2 = opts.bitsPerChannel ?? 1;
  const password = opts.passphrase ?? '';
  const isEncrypted = password.length > 0;

  const rawTextBytes = new TextEncoder().encode(opts.message);
  const payload = isEncrypted
    ? await encryptPayload(rawTextBytes, password)
    : rawTextBytes;

  const capacity = calculateLsbCapacity(src, bitsPerChannel);
  if (payload.byteLength > capacity.maxBytes) {
    throw new Error(
      `Message requires ${payload.byteLength} bytes, but this image only holds ${capacity.maxBytes} bytes at ${bitsPerChannel}-bit density.`
    );
  }

  const frame = new Uint8Array(HEADER_BYTES + payload.byteLength);
  const view = new DataView(frame.buffer);
  const flags =
    (isEncrypted ? FLAG_ENCRYPTED : 0) |
    (bitsPerChannel === 2 ? FLAG_TWO_BITS : 0);

  frame.set(MAGIC, 0);
  frame[4] = FRAME_VERSION;
  frame[5] = flags;
  view.setUint32(6, payload.byteLength, false);
  view.setUint32(10, crc32(payload), false);
  frame.set(payload, HEADER_BYTES);

  const outData = new Uint8ClampedArray(src.data);
  writeBitsIntoPixels(outData, frame, bitsPerChannel);

  const utilizationPercent =
    capacity.maxBytes > 0
      ? Number(((payload.byteLength / capacity.maxBytes) * 100).toFixed(2))
      : 100;

  return {
    pixels: { data: outData, width: src.width, height: src.height },
    payloadBytes: payload.byteLength,
    capacityBytes: capacity.maxBytes,
    utilizationPercent,
    isEncrypted,
    bitsPerChannel,
  };
}

/**
 * Auto-detects (1-bit or 2-bit) and decodes any Vajrapix LSB hidden watermark.
 */
export async function decodeLsbWatermark(
  src: RawPixelBuffer,
  passphrase?: string
): Promise<LsbDecodeResult> {
  for (const bitsPerChannel of [1, 2] as const) {
    const header = readBytesFromPixels(src.data, HEADER_BYTES, bitsPerChannel);
    if (!header || !hasMagicHeader(header)) continue;

    const flags = header[5]!;
    const expectedBits: 1 | 2 = (flags & FLAG_TWO_BITS) !== 0 ? 2 : 1;
    if (expectedBits !== bitsPerChannel) continue;

    const view = new DataView(header.buffer, header.byteOffset, header.byteLength);
    const payloadLength = view.getUint32(6, false);
    const storedCrc = view.getUint32(10, false);

    const capacity = calculateLsbCapacity(src, bitsPerChannel);
    if (payloadLength === 0 || payloadLength > capacity.maxBytes) {
      return {
        found: false,
        isEncrypted: false,
        error: 'Detected a watermark header, but the image appears cropped or compressed.',
      };
    }

    const fullFrame = readBytesFromPixels(
      src.data,
      HEADER_BYTES + payloadLength,
      bitsPerChannel
    );
    if (!fullFrame) {
      return {
        found: false,
        isEncrypted: false,
        error: 'Incomplete watermark payload (image may have been resized).',
      };
    }

    const payload = fullFrame.subarray(HEADER_BYTES);
    if (crc32(payload) !== storedCrc) {
      return {
        found: false,
        isEncrypted: false,
        error:
          'Watermark checksum mismatch — the image was modified or re-compressed (e.g., JPEG/WhatsApp).',
      };
    }

    const isEncrypted = (flags & FLAG_ENCRYPTED) !== 0;
    if (isEncrypted) {
      const password = passphrase ?? '';
      if (!password) {
        return {
          found: true,
          isEncrypted: true,
          requiresPassphrase: true,
          bitsPerChannel,
          payloadBytes: payloadLength,
        };
      }

      try {
        const decrypted = await decryptPayload(payload, password);
        return {
          found: true,
          isEncrypted: true,
          message: new TextDecoder('utf-8', { ignoreBOM: true }).decode(decrypted),
          bitsPerChannel,
          payloadBytes: payloadLength,
        };
      } catch (err) {
        return {
          found: true,
          isEncrypted: true,
          requiresPassphrase: true,
          bitsPerChannel,
          payloadBytes: payloadLength,
          error:
            err instanceof InvalidPassphraseError
              ? err.message
              : 'Failed to decrypt hidden watermark.',
        };
      }
    }

    return {
      found: true,
      isEncrypted: false,
      message: new TextDecoder('utf-8', { ignoreBOM: true }).decode(payload),
      bitsPerChannel,
      payloadBytes: payloadLength,
    };
  }

  return {
    found: false,
    isEncrypted: false,
  };
}
