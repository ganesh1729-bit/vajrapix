import type {
  DistanceEstimateInput, DistanceEstimateResult, DistanceReferencePreset,
} from '../../types/v2';

/** Reference heights in metres. */
export const DISTANCE_REFERENCE_PRESETS = {
  'adult-person': 1.70,
  doorway: 2.05,
  'sedan-height': 1.45,
  'license-plate': 0.11,
  'a4-page': 0.297,
} as const satisfies Record<Exclude<DistanceReferencePreset, 'custom'>, number>;

type Orientation = 'landscape' | 'portrait';

function positive(value: number, name: string) {
  if (!Number.isFinite(value) || value <= 0) throw new RangeError(name + ' must be positive and finite.');
}

export function calculateFieldOfView(focalLength35mm: number, orientation: Orientation = 'landscape') {
  positive(focalLength35mm, 'Equivalent focal length');
  const angle = (mm: number) => 2 * Math.atan((mm / 2) / focalLength35mm) * 180 / Math.PI;
  const portrait = orientation === 'portrait';
  return { verticalDeg: angle(portrait ? 36 : 24), horizontalDeg: angle(portrait ? 24 : 36) };
}

export function estimateDistance(
  input: DistanceEstimateInput & { orientation?: Orientation },
): DistanceEstimateResult {
  const { focalLength35mm, imageHeightPx, subjectHeightPx, realHeightMeters,
    orientation = 'landscape' } = input;
  const { verticalDeg } = calculateFieldOfView(focalLength35mm, orientation);
  positive(imageHeightPx, 'Frame height');
  positive(subjectHeightPx, 'Subject height in pixels');
  positive(realHeightMeters, 'Physical height');
  if (subjectHeightPx > imageHeightPx) throw new RangeError('Subject height exceeds the frame.');
  const fraction = subjectHeightPx / imageHeightPx;
  const sensor = orientation === 'portrait' ? 36 : 24;
  const distanceMeters = (focalLength35mm / sensor) * realHeightMeters / fraction;
  const distanceFeet = distanceMeters / 0.3048;
  positive(distanceFeet, 'Estimated distance in feet');
  const small = subjectHeightPx < 30 || fraction < 0.05;
  return {
    distanceMeters, distanceFeet, fieldOfViewDeg: verticalDeg,
    confidence: small ? 'low' : subjectHeightPx >= 200 && fraction >= 0.25 ? 'high' : 'medium',
    assumptions: [
      'Uncropped 3:2 ' + orientation + ' frame with a ' + sensor + ' mm equivalent vertical sensor span.',
      'The measured height is accurate, fully visible and parallel to the sensor plane.',
      'The pinhole model ignores lens distortion. Confidence reflects framing and pixel count only.',
      ...(small ? ['A small measurement error can substantially change this estimate.'] : []),
    ],
  };
}
