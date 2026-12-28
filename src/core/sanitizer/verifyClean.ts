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
