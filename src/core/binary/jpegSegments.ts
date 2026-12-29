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

function isPrivacyJpegMarker(marker: number, payload: Uint8Array): boolean {
  // Only the fixed structural headers without thumbnails are exempt.
  if (marker === 0xe0) {
    return payload.length !== 14 || String.fromCharCode(...payload.subarray(0, 5)) !== 'JFIF\0' ||
      payload[12] !== 0 || payload[13] !== 0;
  }
  if (marker === 0xee) {
    return payload.length !== 12 || String.fromCharCode(...payload.subarray(0, 5)) !== 'Adobe' ||
      payload[11]! > 2;
  }
  return marker === 0xfe || (marker >= 0xe1 && marker <= 0xef);
}

function readSegmentPreview(marker: number, payload: Uint8Array): string | undefined {
  if (marker < 0xe0) return;
  const length = marker === 0xe1 || marker === 0xfe ? 65535 : 256;
  return new TextDecoder().decode(payload.subarray(0, length)).replace(/[\x00-\x1f]+/g, ' ').trim();
}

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

    if (marker === 0xd9) {
      if (offset < bytes.length) segments.push({
        type: 'Trailing', offset, length: bytes.length - offset, isPrivacyMetadata: true,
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
    let payloadEnd = Math.min(offset + segLength, bytes.length);
    // Scan data may contain stuffed FF, restart markers and further progressive scans.
    if (marker === 0xda) {
      while (payloadEnd < bytes.length) {
        const ff = bytes.indexOf(0xff, payloadEnd);
        if (ff < 0) { payloadEnd = bytes.length; break; }
        const next = bytes[ff + 1];
        payloadEnd = ff;
        if (next === 0xff) payloadEnd++;
        else if (next === 0 || (next !== undefined && next >= 0xd0 && next <= 0xd7)) payloadEnd += 2;
        else break;
      }
    }
    const payload = bytes.subarray(payloadStart, payloadEnd);

    segments.push({
      type:
        JPEG_MARKER_NAMES[marker] ??
        `0xFF${marker.toString(16).toUpperCase().padStart(2, '0')}`,
      offset: markerStart,
      length: payload.length,
      isPrivacyMetadata: isPrivacyJpegMarker(marker, payload),
      preview: readSegmentPreview(marker, payload),
    });

    offset = payloadEnd;
  }

  return segments;
}
