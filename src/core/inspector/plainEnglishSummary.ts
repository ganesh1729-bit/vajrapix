import type { BinaryEvidence, ParsedMetadata, PrivacyRiskReport } from '../../types/metadata';

import type { AiDetectionResult } from '../../types/v3';

export function aiAppendix(ai: AiDetectionResult) {
  const verdict = { 'likely-ai': 'Likely AI', 'likely-camera': 'Likely Camera', inconclusive: 'Inconclusive' };
  return [`Local AI Check · ${ai.modelId} reported ${verdict[ai.verdict]} (${Math.round(ai.aiProbability * 100)}% estimated AI probability).`,
    ...ai.caveats].join(' ');
}

const list = new Intl.ListFormat('en', { type: 'conjunction' });
const sentences = (...parts: (string | false | undefined)[]) => parts.filter(Boolean).join(' ');

// Only human labels from known fields may enter prose. Never stringify raw tags.
function clean(value: unknown): string {
  if (typeof value !== 'string' || value.length > 128 ||
    /ÿØÿ|ÿÙ|‰PNG|\b(?:JFIF|JFXX|GIF8[79]a|ICC_PROFILE)\b|RIFF.{4}WEBP/iu.test(value) ||
    /[\p{C}\uFFFD[\]{}<>·]|binary\s*:|exif\s*(?:MM|II)|(?:MM|II)\*|GPS(?:TimeStamp|DateStamp|Latitude|Longitude)|FocalLength|DateTimeOriginal|LensModel|ExposureTime|ExifTool|SHA-?256|RMSE|\b(?:APP\d+|DQT|SOF\d+|DHT|SOS)\b/iu.test(value)) return '';
  return value.trim().replace(/\s+/g, ' ');
}

function tag(m: ParsedMetadata, ...keys: string[]) {
  for (const key of keys) {
    const value = m.rawTags[key] ?? m.entries.find(t => t.key === key)?.value;
    if (typeof value === 'number' && Number.isFinite(value)) return String(value);
    const text = clean(value);
    if (text) return text;
  }
  return '';
}

function millimeters(text: string) {
  const match = /^(\d+(?:\.\d+)?)(?:\/(\d+))?(?:\s*mm)?$/i.exec(text);
  if (!match) return '';
  const n = Number(match[1]) / Number(match[2] ?? 1);
  return n > 0 && n < 100000 ? Number(n.toFixed(2)) + ' mm' : '';
}

function humanDate(value: string) {
  const stamp = /^(\d{4})[:-](\d\d)[:-](\d\d)(?:[T ]([01]\d|2[0-3]):([0-5]\d):([0-5]\d)(?:\.\d+)?(Z|[+-]\d\d:?\d\d)?)?/.exec(value);
  if (!stamp) return '';
  const [, year, month, day, hour, minute, second, offset] = stamp;
  const date = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
  if (date.getUTCDate() !== Number(day) || date.getUTCMonth() + 1 !== Number(month)) return '';
  const calendar = date.toLocaleDateString('en-GB', { dateStyle: 'long', timeZone: 'UTC' });
  return calendar + (hour ? ' at ' + hour + ':' + minute + ':' + second : '') +
    (offset ? offset === 'Z' ? ' UTC' : ' UTC' + offset : '');
}

function processor(software: string, evidence: BinaryEvidence, device: string) {
  const markers = ['Google Photos', 'Skia', 'WhatsApp', 'Instagram', 'Facebook', 'Photoshop',
    'Lightroom', 'ImageIO', 'iOS', 'Android', 'Google'];
  const match = markers.find(name => software.toLowerCase().includes(name.toLowerCase()));
  if (match) return match === 'Google' ? 'Google software' : match;
  const encoder = clean(evidence.encoder);
  if (/Photoshop/i.test(encoder)) return 'Photoshop';
  if (/WhatsApp|Meta marker/i.test(encoder)) return 'a Meta app';
  if (!device && /Google|Skia/i.test(encoder)) return 'Google software';
  return '';
}

function compression(m: ParsedMetadata, e: BinaryEvidence) {
  const j = e.jpeg;
  const format = j?.frame?.startsWith('SOF0') ? 'baseline JPEG' : j?.frame?.startsWith('SOF2')
    ? 'progressive JPEG' : m.format === 'unknown' ? 'image' : m.format.toUpperCase();
  const size = m.fileSizeBytes >= 1e6 ? (m.fileSizeBytes / 1e6).toFixed(2) + ' MB'
    : m.fileSizeBytes >= 1000 ? (m.fileSizeBytes / 1000).toFixed(1) + ' KB' : m.fileSizeBytes + ' bytes';
  const color = clean(j?.subsampling);
  const quality = j?.quality && Number.isFinite(j.quality) ? (j.standard
    ? 'standard tables at roughly ' + j.quality + '% quality'
    : 'custom compression tables equivalent to roughly ' + j.quality + '% standard quality') : '';
  const settings = [quality, color && color + ' color sampling'].filter(Boolean);
  const profile = clean(e.colorProfile);
  const markers = e.aiMarkers.map(clean).filter(Boolean);
  const auxiliary = (e.auxiliary ?? []).map(clean).filter(Boolean);
  return sentences(
    'The ' + format + ' file is ' + size + (settings.length ? ' and uses ' + list.format(settings) : '') + '.',
    profile && 'It contains ' + (profile === 'Embedded ICC profile' ? 'an ICC color profile' : 'the ' + profile + ' color profile') + '.',
    auxiliary.some(t => /gain map|ultra hdr/i.test(t)) && 'The metadata contains an HDR gain map marker.',
    markers.some(t => /c2pa|jumbf/i.test(t)) && 'It includes an unverified content credential marker.',
    markers.some(t => /prompt|diffusion|comfyui|midjourney|novelai/i.test(t)) && 'The metadata includes image generation markers.',
    e.trailing ? 'Another ' + e.trailing.bytes + ' bytes follow the image data.'
      : m.format !== 'unknown' && m.binaryChunks.length > 0 && 'The scan detected no data appended after the image.'
  );
}

export function plainEnglishSummary(m: ParsedMetadata, e: BinaryEvidence, risk: PrivacyRiskReport, ai?: AiDetectionResult) {
  const device = clean(m.device) || [tag(m, 'Make'), tag(m, 'Model')].filter(Boolean).join(' ');
  const software = clean(m.software) || tag(m, 'Software', 'CreatorTool');
  const app = processor(software, e, device);
  const date = humanDate(clean(m.dateTaken) || tag(m, 'DateTimeOriginal'));
  const zone = clean(e.timezone).match(/UTC[+-]\d{2}:\d{2}/)?.[0];
  const focal = millimeters(tag(m, 'FocalLength'));
  const equivalent = millimeters(tag(m, 'FocalLengthIn35mmFormat', 'FocalLengthIn35mmFilm', 'FocalLength35mm'));
  const lens = tag(m, 'LensModel');
  const optics = [lens, focal, equivalent].filter(Boolean);
  const lensDescription = focal ? 'The ' + (lens ? lens + ' ' : '') + 'lens has a focal length of ' + focal +
    (equivalent ? ' (' + equivalent + ' full-frame equivalent)' : '') + '.'
    : sentences(lens && 'The lens is identified as ' + lens + '.',
      equivalent && 'The full-frame equivalent focal length is ' + equivalent + '.');
  const gps = m.gps && Number.isFinite(m.gps.latitude) && Number.isFinite(m.gps.longitude) &&
    Math.abs(m.gps.latitude) <= 90 && Math.abs(m.gps.longitude) <= 180 ? m.gps : undefined;
  const clues = e.filenameLeaks.map(clean);
  const hdr = [...clues, clean(e.captureMode)].some(t => /\bHDR\b/i.test(t));
  const stamped = clues.some(t => /timestamp|\d{4}[-:]?\d\d[-:]?\d\d/i.test(t));
  const preview = m.thumbnail;
  const sparse = !device && !gps && !optics.length;
  const verdict = app ? 'The file shows signs of prior processing by ' + app +
    (e.jpeg?.standard === false ? ', likely including JPEG re-encoding' : '') +
    (sparse ? ' and partial metadata removal.' : '.')
    : device ? 'The camera metadata identifies the device as ' + device + '.'
    : gps ? 'The file retains precise location data.'
    : software ? 'The file identifies ' + software + ' as its software.'
    : e.jpeg?.frame?.startsWith('SOF2') ? 'This JPEG uses progressive encoding.'
    : 'The file contains ' + m.fileSizeBytes.toLocaleString('en-US') + ' bytes of image and header data.';

  const origin = sentences(
    app && verdict,
    device && 'The recorded device is ' + device + '.',
    !app && software && 'The software tag identifies ' + software + '.',
    date && 'The recorded capture date is ' + date + '.',
    zone && 'The inferred time offset is ' + zone + '.',
    gps && 'The GPS coordinates are ' + gps.latitude + ', ' + gps.longitude + '.',
    lensDescription,
    !!preview && 'An embedded preview' + (preview.width && preview.height ? ' measuring ' + preview.width + ' × ' + preview.height + ' pixels' : '') + ' survives in the file.',
    stamped && 'The filename retains a capture timestamp.',
    hdr && 'The filename suggests HDR mode.'
  );
  const targets = [device && 'the ' + device + ' device identity', gps && 'the exact GPS coordinates',
    date && 'the capture timestamp', optics.length && 'the lens tags', preview && 'the embedded preview',
    software && 'the software tag', e.trailing && 'the appended data', e.aiMarkers.length && 'the embedded markers']
    .filter((item): item is string => typeof item === 'string' && !!item);
  if (!targets.length && (risk.score || m.totalTagCount)) targets.push('the remaining embedded metadata');
  const action = sentences(
    !!targets.length && 'Sanitizer will strip ' + list.format(targets) + '.',
    (!!clues.length || hdr) && 'Enable filename scrubbing to replace the original ' + (stamped ? 'date-stamped ' : '') + 'filename.'
  );
  const paragraphs = [origin, compression(m, e), action].filter(Boolean);
  if (paragraphs.length === 1) paragraphs.unshift(verdict);
  if (ai) paragraphs.push(aiAppendix(ai));
  return { verdict, paragraphs };
}
