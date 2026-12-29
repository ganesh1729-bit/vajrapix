import type { CleanProofReport } from '../../types/image';
import type { ParsedMetadata } from '../../types/metadata';
import { parseImageMetadata } from '../metadata/exifParser';

/**
 * Re-parses the sanitized output buffer from scratch to independently prove
 * that GPS, EXIF tags, leaked thumbnails, and privacy chunks were eliminated.
 */
export async function verifyCleanedImage(
  beforeMeta: ParsedMetadata,
  cleanedBuffer: ArrayBuffer
): Promise<CleanProofReport> {
  const afterMeta = await parseImageMetadata(cleanedBuffer);

  const afterKeys = new Set(afterMeta.entries.map((e) => e.key));
  const removedFields = beforeMeta.entries
    .filter((e) => !afterKeys.has(e.key))
    .map((e) => e.label);

  if (beforeMeta.thumbnail && !afterMeta.thumbnail) {
    removedFields.unshift('Embedded EXIF Preview Thumbnail');
  }

  const privacySegmentsBefore = beforeMeta.binaryChunks.filter(
    (c) => c.isPrivacyMetadata
  ).length;
  const privacySegmentsAfter = afterMeta.binaryChunks.filter(
    (c) => c.isPrivacyMetadata
  ).length;

  const residualWarnings: string[] = [];
  const chunks = afterMeta.binaryChunks;
  const data = new Uint8Array(cleanedBuffer);
  const validContainer = (() => {
    switch (afterMeta.format) {
      case 'png':
        return chunks.some(c => c.type === 'IDAT') &&
          chunks.some(c => c.type === 'IEND' && c.offset + 12 === data.length) &&
          chunks.every(c => c.isValidCrc !== false);
      case 'jpeg':
        return chunks.some(c => c.type.startsWith('SOS')) &&
          data.at(-2) === 0xff && data.at(-1) === 0xd9;
      case 'webp': {
        let next = 12;
        let hasFrame = false;
        for (const { offset, length, type } of chunks) {
          if (offset !== next) return false;
          next = offset + 8 + length + (length % 2);
          if (next > data.length) return false;
          if (type === 'VP8L') {
            if (length < 5 || data[offset + 8] !== 0x2f) return false;
            hasFrame = true;
          }
          if (type === 'VP8 ') {
            if (length < 10 || data[offset + 11] !== 0x9d ||
                data[offset + 12] !== 1 || data[offset + 13] !== 0x2a) return false;
            hasFrame = true;
          }
        }
        return hasFrame && next === data.length &&
          new DataView(cleanedBuffer).getUint32(4, true) + 8 === data.length;
      }
      default:
        return false;
    }
  })();
  if (!validContainer) {
    residualWarnings.push('The encoded file is incomplete, damaged or unsupported.');
  }
  if (afterMeta.gps) {
    residualWarnings.push('GPS coordinates still detected in output.');
  }
  if (afterMeta.thumbnail) {
    residualWarnings.push('Embedded EXIF thumbnail still detected in output.');
  }
  if (afterMeta.totalTagCount > 0) {
    residualWarnings.push(
      `${afterMeta.totalTagCount} residual metadata tag(s) detected.`
    );
  }
  if (privacySegmentsAfter > 0) {
    residualWarnings.push(
      `${privacySegmentsAfter} privacy binary segment(s) still present.`
    );
  }

  return {
    isVerifiedClean: residualWarnings.length === 0,
    originalTagCount: beforeMeta.totalTagCount + (beforeMeta.thumbnail ? 1 : 0),
    remainingTagCount: afterMeta.totalTagCount + (afterMeta.thumbnail ? 1 : 0),
    removedFields,
    residualWarnings,
    privacySegmentsBefore,
    privacySegmentsAfter,
  };
}
