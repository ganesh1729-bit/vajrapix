import type { ImageDimensions } from '../../types/image';
import type { ParsedMetadata, PrivacyRiskReport } from '../../types/metadata';

export interface FilenameLeakAnalysis {
  leaksDetected: boolean;
  sourceHint?: string;
  leakedDate?: string;
  warnings: string[];
  shouldRename: boolean;
}

export interface ProvenanceHint {
  label: string;
  detail: string;
  tone: 'info' | 'caution' | 'safe';
}

function formatDateParts(y: string, m: string, d: string, hh?: string, mm?: string, ss?: string): string {
  const datePart = `${y}-${m}-${d}`;
  if (hh && mm && ss) return `${datePart} ${hh}:${mm}:${ss}`;
  if (hh && mm) return `${datePart} ${hh}:${mm}`;
  return datePart;
}

/**
 * Inspects common smartphone, camera, and messenger filename patterns to warn
 * users about timestamps or source fingerprints embedded in the filename itself.
 */
export function analyzeFilenameLeaks(filename: string): FilenameLeakAnalysis {
  const warnings: string[] = [];
  let sourceHint: string | undefined;
  let leakedDate: string | undefined;

  // WhatsApp Image YYYY-MM-DD at HH.MM.SS
  const waMatch = filename.match(
    /WhatsApp\s+(?:Image|Photo)\s+(\d{4})-(\d{2})-(\d{2})(?:\s+at\s+(\d{2})\.(\d{2})\.(\d{2}))?/i
  );
  if (waMatch) {
    sourceHint = 'WhatsApp export';
    leakedDate = formatDateParts(
      waMatch[1]!,
      waMatch[2]!,
      waMatch[3]!,
      waMatch[4],
      waMatch[5],
      waMatch[6]
    );
    warnings.push(`Filename reveals WhatsApp source and date (${leakedDate}).`);
  }

  // Pixel / Android camera: PXL_YYYYMMDD_HHMMSS...
  const pxlMatch = filename.match(/PXL_(\d{4})(\d{2})(\d{2})_(\d{2})(\d{2})(\d{2})/i);
  if (pxlMatch) {
    sourceHint = sourceHint ?? 'Google Pixel camera';
    leakedDate = formatDateParts(
      pxlMatch[1]!,
      pxlMatch[2]!,
      pxlMatch[3]!,
      pxlMatch[4],
      pxlMatch[5],
      pxlMatch[6]
    );
    warnings.push(`Google Pixel filename exposes exact capture timestamp (${leakedDate}).`);
  }

  // Generic Android / Camera: IMG_YYYYMMDD_HHMMSS or Screenshot_YYYYMMDD-HHMMSS
  const genericTsMatch = filename.match(
    /(IMG|Screenshot|VID|PANO|MVIMG)[_-](\d{4})(\d{2})(\d{2})[_-](\d{2})(\d{2})(\d{2})/i
  );
  if (genericTsMatch && !leakedDate) {
    const prefix = genericTsMatch[1]!.toUpperCase();
    sourceHint = prefix === 'SCREENSHOT' ? 'Device screenshot' : 'Smartphone camera';
    leakedDate = formatDateParts(
      genericTsMatch[2]!,
      genericTsMatch[3]!,
      genericTsMatch[4]!,
      genericTsMatch[5],
      genericTsMatch[6],
      genericTsMatch[7]
    );
    warnings.push(`Filename leaks exact ${prefix.toLowerCase()} timestamp (${leakedDate}).`);
  }

  // iOS sequence: IMG_XXXX.JPG / .HEIC / .PNG
  if (!sourceHint && /^IMG_\d{4,5}\b/i.test(filename)) {
    sourceHint = 'Apple iPhone / iOS camera roll';
    warnings.push('Sequential iOS filename ("IMG_XXXX") leaks approximate photo roll count.');
  }

  // DSLR Nikon/Sony pattern
  if (!sourceHint && /^(DSC|DSCF|DSCN|_MG_|IMG_)\d{4}/i.test(filename)) {
    sourceHint = 'Dedicated DSLR / mirrorless camera';
    warnings.push('Camera sequence filename identifies raw camera export.');
  }

  // HDR / Burst / Portrait qualifiers
  if (/_(HDR|BURST|PORTRAIT|NIGHT|COVER)\b/i.test(filename)) {
    warnings.push('Filename suffix reveals camera capture mode (e.g., HDR/Burst/Portrait).');
  }

  return {
    leaksDetected: warnings.length > 0,
    sourceHint,
    leakedDate,
    warnings,
    shouldRename: warnings.length > 0,
  };
}

/**
 * Estimates image provenance / re-compression status from pixel count, byte size,
 * MIME type, and parsed metadata count.
 */
export function inferProvenanceHint(
  meta: ParsedMetadata,
  dimensions: ImageDimensions | null
): ProvenanceHint {
  const pixelCount = dimensions ? dimensions.width * dimensions.height : 0;
  const bytesPerPixel = pixelCount > 0 ? meta.fileSizeBytes / pixelCount : 0;

  if (meta.totalTagCount >= 10 || (meta.gps && meta.device)) {
    return {
      label: 'Likely Original Camera / Unstripped File',
      detail: 'Rich EXIF headers remain intact — sanitize before sharing publicly.',
      tone: 'caution',
    };
  }

  if (
    meta.format === 'jpeg' &&
    meta.totalTagCount <= 2 &&
    pixelCount > 0 &&
    bytesPerPixel < 0.35
  ) {
    return {
      label: 'Likely Stripped / Re-compressed Copy',
      detail:
        'Low metadata and aggressive JPEG compression often indicate WhatsApp, Telegram, or social media re-encoding.',
      tone: 'info',
    };
  }

  if (meta.totalTagCount === 0 && meta.binaryChunks.every((c) => !c.isPrivacyMetadata)) {
    return {
      label: 'Clean Headers Detected',
      detail: 'No EXIF, GPS, or privacy binary chunks found in file headers.',
      tone: 'safe',
    };
  }

  return {
    label: 'Partial Metadata Present',
    detail: `${meta.totalTagCount} metadata entry(ies) found. Review table below before sharing.`,
    tone: 'caution',
  };
}

export async function computeSha256Hex(buffer: ArrayBuffer): Promise<string> {
  const hashBuf = await crypto.subtle.digest('SHA-256', buffer);
  const bytes = new Uint8Array(hashBuf);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function buildForensicReportJson(params: {
  filename: string;
  mimeType: string;
  dimensions: ImageDimensions | null;
  sha256: string;
  metadata: ParsedMetadata;
  risk: PrivacyRiskReport;
  filenameAnalysis: FilenameLeakAnalysis;
  provenance: ProvenanceHint;
}): string {
  // Exclude raw binary thumbnail bytes from JSON report to keep export compact and readable
  const { thumbnail, ...restMeta } = params.metadata;
  const payload = {
    tool: 'Vajrapix Forensic Inspector (Local Zero-Upload)',
    exportedAt: new Date().toISOString(),
    file: {
      name: params.filename,
      mimeType: params.mimeType,
      sizeBytes: params.metadata.fileSizeBytes,
      dimensions: params.dimensions,
      sha256: params.sha256,
    },
    risk: params.risk,
    provenance: params.provenance,
    filenameAnalysis: params.filenameAnalysis,
    hasEmbeddedThumbnail: Boolean(thumbnail),
    embeddedThumbnailInfo: thumbnail
      ? {
          mimeType: thumbnail.mimeType,
          sizeBytes: thumbnail.sizeBytes,
          width: thumbnail.width,
          height: thumbnail.height,
        }
      : null,
    metadata: restMeta,
  };
  return JSON.stringify(payload, null, 2);
}
