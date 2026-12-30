import type {
  ParsedMetadata,
  PrivacyRiskReport,
  RiskFinding,
  RiskLevel,
} from '../../types/metadata';

const SERIAL_KEYS = [
  'SerialNumber',
  'BodySerialNumber',
  'InternalSerialNumber',
  'LensSerialNumber',
];

const IDENTITY_KEYS = [
  'Artist',
  'Creator',
  'CameraOwnerName',
  'OwnerName',
  'XPAuthor',
  'HostComputer',
];

function hasNonEmptyTag(raw: Record<string, unknown>, key: string): boolean {
  const val = raw[key];
  if (typeof val === 'string') return val.trim().length > 0;
  return Boolean(val);
}

/**
 * Evaluates extracted metadata and produces a deterministic 0-100 risk score
 * along with plain-English findings for the Inspector UI.
 */
export function scorePrivacyRisk(meta: ParsedMetadata): PrivacyRiskReport {
  const findings: RiskFinding[] = [];
  let score = 0;

  if (meta.gps) {
    score += 50;
    findings.push({
      id: 'gps-location',
      severity: 'high',
      category: 'location',
      title: 'Exact GPS Location Embedded',
      detail: `Coordinates (${meta.gps.latitude}, ${meta.gps.longitude}) pinpoint where this photo was taken.`,
    });
  }

  if (meta.thumbnail) {
    score += 30;
    const dimLabel =
      meta.thumbnail.width && meta.thumbnail.height
        ? ` (${meta.thumbnail.width}×${meta.thumbnail.height})`
        : '';
    findings.push({
      id: 'leaked-thumbnail',
      severity: 'high',
      category: 'thumbnail',
      title: `Embedded EXIF Preview Thumbnail${dimLabel}`,
      detail:
        'A hidden preview image is stored inside the header. If you cropped this photo, the original uncropped version may still be visible inside.',
    });
  }

  const foundSerial = SERIAL_KEYS.find((k) => hasNonEmptyTag(meta.rawTags, k));
  if (foundSerial) {
    score += 25;
    findings.push({
      id: 'hardware-serial',
      severity: 'high',
      category: 'device',
      title: 'Unique Hardware Serial Number Found',
      detail: `Tag "${foundSerial}" can uniquely link photos back to a specific physical camera or lens.`,
    });
  }

  if (meta.device) {
    score += 15;
    findings.push({
      id: 'device-fingerprint',
      severity: 'caution',
      category: 'device',
      title: `Device Identified: ${meta.device}`,
      detail: 'Reveals the exact smartphone or camera model used to capture this image.',
    });
  }

  if (meta.dateTaken) {
    score += 12;
    findings.push({
      id: 'capture-timestamp',
      severity: 'caution',
      category: 'datetime',
      title: 'Exact Capture Date & Time Stored',
      detail: `Timestamp (${meta.dateTaken}) reveals when the photo was taken or edited.`,
    });
  }

  const identityKey = IDENTITY_KEYS.find((k) => hasNonEmptyTag(meta.rawTags, k));
  if (identityKey) {
    score += 20;
    findings.push({
      id: 'owner-identity',
      severity: 'high',
      category: 'software',
      title: 'Author or Owner Name Embedded',
      detail: `Field "${identityKey}" contains identifying owner/author text.`,
    });
  } else if (meta.software) {
    score += 8;
    findings.push({
      id: 'software-trace',
      severity: 'caution',
      category: 'software',
      title: `Editing Software Trace: ${meta.software}`,
      detail: 'Reveals the OS version or editing application that last saved this file.',
    });
  }

  const rawTextChunks = meta.binaryChunks.filter(
    (c) =>
      c.isPrivacyMetadata &&
      (c.type === 'tEXt' || c.type === 'iTXt' || c.type === 'zTXt' || c.type.startsWith('COM'))
  );
  if (rawTextChunks.length > 0) {
    score += 10;
    findings.push({
      id: 'embedded-text-chunks',
      severity: 'caution',
      category: 'other',
      title: `${rawTextChunks.length} Hidden Text/Comment Chunk(s)`,
      detail:
        'Embedded binary text blocks can hold AI generation prompts, author notes, or app metadata.',
    });
  }

  if (meta.binaryChunks.some(c => c.type === 'Trailing')) {
    score += 20;
    findings.push({ id: 'trailing', severity: 'caution', category: 'other',
      title: 'Appended data', detail: 'The file continues after the image ends. Check the signature before sharing.' });
  }
  if (!score && (meta.totalTagCount || meta.binaryChunks.some(c => c.isPrivacyMetadata))) {
    score = 8;
    findings.push({ id: 'unclassified', severity: 'caution', category: 'other',
      title: 'Additional metadata', detail: 'Review the embedded fields and binary blocks before sharing.' });
  }
  if (['unknown', 'gif', 'bmp'].includes(meta.format) && !score) {
    findings.push({ id: 'limited', severity: 'caution', category: 'other',
      title: 'Limited inspection', detail: 'This format does not support a complete binary inspection.' });
  }

  const clampedScore = Math.min(100, Math.max(0, score));
  let level: RiskLevel = 'safe';
  if (clampedScore >= 45) {
    level = 'high';
  } else if (clampedScore >= 15 || meta.totalTagCount > 0 || findings.length > 0) {
    level = 'caution';
  }

  let summary: string;
  if (level === 'high') {
    summary =
      'High privacy exposure: sensitive personal or location data is embedded in this file. Sanitize before sharing.';
  } else if (level === 'caution') {
    summary =
      meta.totalTagCount > 0
        ? `${meta.totalTagCount} metadata tag(s) detected. Review the findings before sharing.`
        : 'Inspection needs review. Check the findings below.';
  } else {
    summary = 'No personal metadata, GPS coordinates or hidden thumbnails detected in supported headers.';
  }

  return {
    level,
    score: clampedScore,
    summary,
    findings,
  };
}
