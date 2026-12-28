import type { BinaryChunkInfo } from '../../types/metadata';

const JPEG_MARKER_NAMES: Record<number, string> = {
  0xe0: 'APP0 (JFIF)',
  0xe1: 'APP1 (EXIF/XMP)',
  0xe2: 'APP2 (ICC Profile)',
  0xe3: 'APP3',
  0xe4: 'APP4',
  0xe5: 'APP5',
  0xe6: 'APP6',
  0xe7: 'APP7',
  0xe8: 'APP8',
  0xe9: 'APP9',
  0xea: 'APP10',
  0xeb: 'APP11',
  0xec: 'APP12 (Ducky/PictureInfo)',
  0xed: 'APP13 (IPTC/Photoshop)',
  0xee: 'APP14 (Adobe)',
  0xef: 'APP15',
  0xfe: 'COM (Comment)',
  0xdb: 'DQT (Quantization)',
  0xc0: 'SOF0 (Baseline DCT)',
  0xc2: 'SOF2 (Progressive DCT)',
  0xc4: 'DHT (Huffman)',
  0xda: 'SOS (Image Data)',
};

export function isJpeg(bytes: Uint8Array): boolean {
  return bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xd8;
}

function isPrivacyJpegMarker(marker: number): boolean {
  // APP1..APP13, APP15, and COM carry EXIF, XMP, ICC, IPTC, or user comments.
  // APP0 (JFIF) and APP14 (Adobe color transform) are standard encoder structural headers.
  if (marker === 0xfe) return true;
  if (marker >= 0xe1 && marker <= 0xed) return true;
  if (marker === 0xef) return true;
  return false;
}

function readSegmentPreview(marker: number, payload: Uint8Array): string | undefined {
  if (marker === 0xfe || marker === 0xe1 || marker === 0xed) {
    const decoder = new TextDecoder('utf-8', { fatal: false });
    const text = decoder
      .decode(payload.subarray(0, Math.min(payload.length, 160)))
      .replace(/[^\x20-\x7e]+/g, ' ')
      .trim();
    if (!text) return undefined;
    return text.length > 120 ? `${text.slice(0, 120)}…` : text;
  }
  return undefined;
}

/**
 * Scans JPEG marker segments prior to entropy-coded image data (SOS).
 * Used both for forensic inspection and post-sanitization clean verification.
 */
export function parseJpegSegments(bytes: Uint8Array): BinaryChunkInfo[] {
  if (!isJpeg(bytes)) return [];

  const segments: BinaryChunkInfo[] = [];
  let offset = 2;

  while (offset + 1 < bytes.length) {
    if (bytes[offset] !== 0xff) {
      offset++;
      continue;
    }

    // Skip padding 0xFF bytes
    while (offset < bytes.length && bytes[offset] === 0xff) {
      offset++;
    }
    if (offset >= bytes.length) break;

    const marker = bytes[offset]!;
    const markerStart = offset - 1;
    offset++;

    // EOI or SOS ends header scanning
    if (marker === 0xd9) break;
    if (marker === 0xda) {
      segments.push({
        type: JPEG_MARKER_NAMES[marker] ?? 'SOS',
        offset: markerStart,
        length: bytes.length - markerStart,
        isPrivacyMetadata: false,
      });
      break;
    }

    // Standalone markers without length fields (RST0-RST7, TEM, SOI) and byte-stuffed 0x00
    if ((marker >= 0xd0 && marker <= 0xd8) || marker === 0x01 || marker === 0x00) {
      continue;
    }

    if (offset + 2 > bytes.length) break;
    const segLength = ((bytes[offset]! << 8) | bytes[offset + 1]!) >>> 0;
    if (segLength < 2) break;

    const payloadStart = offset + 2;
    const payloadEnd = Math.min(offset + segLength, bytes.length);
    const payload = bytes.subarray(payloadStart, payloadEnd);

    segments.push({
      type:
        JPEG_MARKER_NAMES[marker] ??
        `0xFF${marker.toString(16).toUpperCase().padStart(2, '0')}`,
      offset: markerStart,
      length: segLength - 2,
      isPrivacyMetadata: isPrivacyJpegMarker(marker),
      preview: readSegmentPreview(marker, payload),
    });

    offset = payloadEnd;
  }

  return segments;
}
