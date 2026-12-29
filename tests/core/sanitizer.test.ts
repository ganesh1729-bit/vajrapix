import { describe, expect, it } from 'vitest';
import { getPresetById, SANITIZE_PRESETS } from '../../src/core/sanitizer/presets';
import { computeTargetDimensions } from '../../src/core/sanitizer/stripAndExport';
import { verifyCleanedImage } from '../../src/core/sanitizer/verifyClean';
import { parseImageMetadata } from '../../src/core/metadata/exifParser';
import type { PresetId } from '../../src/types/image';
import {
  buildLeakyPngWithText,
  buildMinimalCleanPng,
  createMockMetadata,
} from '../fixtures/syntheticImages';

describe('SANITIZE_PRESETS', () => {
  it('contains all 6 expected presets with valid options', () => {
    expect(SANITIZE_PRESETS).toHaveLength(6);
    const ids = SANITIZE_PRESETS.map((p) => p.id);
    expect(ids).toEqual([
      'standard-clean',
      'whatsapp-doc',
      'public-social',
      'email-safe',
      'lossless-clean',
      'webp-tiny',
    ]);

    for (const preset of SANITIZE_PRESETS) {
      expect(getPresetById(preset.id).id).toBe(preset.id);
      if (preset.options.format !== 'image/png') {
        expect(preset.options.quality).toBeGreaterThan(0);
        expect(preset.options.quality).toBeLessThanOrEqual(1);
      }
    }
  });

  it('defaults to full-resolution PNG or Q95 JPEG without resizing', () => {
    const id = SANITIZE_PRESETS[0]!.id;
    expect(getPresetById(id, 'image/png').options).toEqual({ format: 'image/png' });
    const photo = getPresetById(id, 'image/jpeg').options;
    expect(photo).toMatchObject({ format: 'image/jpeg', quality: 0.95 });
    expect(photo.resize).toBeUndefined();
  });

  it('throws on unknown preset id', () => {
    expect(() => getPresetById('nonexistent' as PresetId)).toThrow(
      /Unknown sanitize preset/
    );
  });
});

describe('computeTargetDimensions', () => {
  it('preserves original dimensions when no resize options are passed', () => {
    expect(computeTargetDimensions(4000, 3000)).toEqual({
      width: 4000,
      height: 3000,
    });
  });

  it('locks aspect ratio and never upscales smaller images', () => {
    expect(
      computeTargetDimensions(4000, 2000, { maxWidth: 2000, maxHeight: 2000 })
    ).toEqual({ width: 2000, height: 1000 });

    expect(
      computeTargetDimensions(800, 600, { maxWidth: 1920, maxHeight: 1920 })
    ).toEqual({ width: 800, height: 600 });
  });

  it('handles non-aspect-locked resize without upscaling', () => {
    expect(
      computeTargetDimensions(1000, 2000, {
        maxWidth: 1500,
        maxHeight: 500,
        maintainAspectRatio: false,
      })
    ).toEqual({ width: 1000, height: 500 });
  });

  it('clamps extreme aspect ratios to at least 1px and guards non-positive input', () => {
    expect(
      computeTargetDimensions(4000, 1, { maxWidth: 1000, maxHeight: 1000 })
    ).toEqual({ width: 1000, height: 1 });

    expect(
      computeTargetDimensions(1, 1, { maxWidth: 500, maxHeight: 500 })
    ).toEqual({ width: 1, height: 1 });

    expect(() => computeTargetDimensions(0, 100, { maxWidth: 50 })).toThrow();
    expect(() => computeTargetDimensions(-10, 100)).toThrow();
  });
});

describe('verifyCleanedImage', () => {
  it('verifies clean output removes previously detected entries and thumbnail', async () => {
    const leakyPng = buildLeakyPngWithText('Author', 'Alice');
    const beforeMeta = await parseImageMetadata(leakyPng);
    const beforeWithThumb = createMockMetadata({
      ...beforeMeta,
      thumbnail: {
        bytes: new Uint8Array([0xff, 0xd8]),
        mimeType: 'image/jpeg',
        sizeBytes: 128,
      },
    });

    const cleanBuf = buildMinimalCleanPng().slice().buffer;
    const proof = await verifyCleanedImage(beforeWithThumb, cleanBuf);

    expect(proof.isVerifiedClean).toBe(true);
    expect(proof.remainingTagCount).toBe(0);
    expect(proof.privacySegmentsBefore).toBeGreaterThan(0);
    expect(proof.privacySegmentsAfter).toBe(0);
    expect(proof.removedFields).toContain('Embedded EXIF Preview Thumbnail');
    expect(proof.residualWarnings).toEqual([]);
  });

  it('reports residual warnings when privacy chunks remain after cleaning', async () => {
    const leakyPng = buildLeakyPngWithText('Comment', 'Still here');
    const beforeMeta = await parseImageMetadata(leakyPng);
    const proof = await verifyCleanedImage(beforeMeta, leakyPng.slice().buffer);

    expect(proof.isVerifiedClean).toBe(false);
    expect(proof.remainingTagCount).toBeGreaterThan(0);
    expect(proof.privacySegmentsAfter).toBeGreaterThan(0);
    expect(proof.residualWarnings.length).toBeGreaterThan(0);
  });
});
