import type { BinaryEvidence, ParsedMetadata, PrivacyRiskReport } from '../../types/metadata';

const join = (items: (string | undefined | false | number)[]) => items.filter(Boolean).join(' · ');
const compact = (text: string) => text.length > 120 ? text.slice(0, 119) + '…' : text;

function processing(m: ParsedMetadata, e: BinaryEvidence) {
  // Distinguish an explicit software tag from a hardware make or a generic DQT fit.
  const software = [m.software, ...m.entries.filter(t => /software|creatortool|processingsoftware/i.test(t.key))
    .map(t => t.value)].filter(Boolean).join(' ');
  const comments = m.binaryChunks.filter(c => /^(COM|APP1\b|tEXt|iTXt)/.test(c.type))
    .map(c => c.preview?.slice(0, 512)).join(' ');
  const signals = software + ' ' + comments;
  const encoder = e.encoder ?? '';
  const platform = /WhatsApp/i.test(signals) ? 'WhatsApp'
    : /Instagram/i.test(signals) ? 'Instagram'
    : /Facebook|FBMD/i.test(signals) ? 'Facebook'
    : /Photoshop/i.test(signals) ? 'Adobe Photoshop'
    : /Lightroom/i.test(signals) ? 'Adobe Lightroom'
    : /Google Photos/i.test(signals) ? 'Google Photos'
    : /Skia/i.test(signals) ? 'Google Skia'
    : /Google/i.test(software) ? 'Google software'
    : /ImageIO|\biOS\b/i.test(signals) ? 'Apple iOS / ImageIO'
    : /Android/i.test(software) ? 'Android'
    : /Photoshop/i.test(encoder) ? 'Adobe Photoshop'
    : /WhatsApp|Meta marker/i.test(encoder) ? 'Meta platform'
    : /Google|Skia/i.test(encoder) && !m.device ? 'Google software' : '';
  const custom = e.jpeg?.quality && e.jpeg.standard === false;
  const optics = m.entries.some(t => /lens|focallength|aperture/i.test(t.key));
  const sparse = !m.device && !m.gps && !optics;
  if (platform) {
    const signature = 'A ' + platform + ' marker' + (custom ? ' and custom JPEG quantization tables' : '');
    const inference = custom ? 'suggest a prior re-encode' : 'suggests prior processing';
    return signature.replace(/^A ([AEIO])/,'An $1') + ' ' + inference + (sparse
      ? ' consistent with partial metadata stripping.' : '.');
  }
  if (software) return 'Software tag records ' + compact(software) + '.';
  if (m.device || m.gps) return join([m.device, m.gps && 'GPS coordinates', m.dateTaken]) + ' retained in metadata.';
  if (e.aiMarkers.length) return e.aiMarkers.join(' · ') + '.';
  if (e.jpeg?.frame?.startsWith('SOF2')) return 'Progressive JPEG encoding, consistent with a web export.';
  return join([m.format === 'unknown' ? 'Image container' : m.format.toUpperCase(), m.fileSizeBytes + ' bytes',
    custom ? 'custom JPEG quantization' : e.jpeg?.standard && 'standard IJG quantization']) + '.';
}

function encoding(m: ParsedMetadata, e: BinaryEvidence) {
  const j = e.jpeg;
  const mode = j?.frame?.startsWith('SOF0') ? 'Baseline DCT (SOF0)'
    : j?.frame?.startsWith('SOF2') ? 'Progressive DCT (SOF2)' : j?.frame;
  const quality = j?.quality && (j.standard ? 'IJG standard ~' + j.quality + '%'
    : 'custom tables ~' + j.quality + '% IJG equivalent');
  return join([m.format !== 'unknown' && m.format.toUpperCase(), mode,
    j?.bitDepth && j.bitDepth + '-bit', j?.subsampling,
    j?.bpp && j.bpp.toFixed(2) + ' bits/pixel',
    j?.compressionRatio && j.compressionRatio.toFixed(2) + ':1 compression',
    j?.tables.length && j.tables.length + ' DQT table' + (j.tables.length === 1 ? '' : 's'), quality,
    j?.rmse !== undefined && 'RMSE ' + j.rmse.toFixed(2)]);
}

function structure(m: ParsedMetadata, e: BinaryEvidence) {
  const chunks = m.binaryChunks.filter(c => c.type !== 'Trailing');
  const names = [...new Set(chunks.map(c => c.type.split(' ')[0]))];
  const tail = e.trailing ? e.trailing.bytes + ' appended bytes (' + e.trailing.kind + ')'
    : chunks.length && m.format !== 'unknown' ? '0 trailing bytes detected' : '';
  return join([m.fileSizeBytes + ' bytes',
    chunks.length && chunks.length + (m.format === 'jpeg' ? ' segments' : ' chunks'),
    names.slice(0, 20).join('/'), e.colorProfile && 'ICC ' + e.colorProfile,
    ...(e.auxiliary ?? []), ...e.aiMarkers, tail]);
}

export function plainEnglishSummary(m: ParsedMetadata, e: BinaryEvidence, risk: PrivacyRiskReport) {
  const verdict = processing(m, e);
  const extra = m.entries.filter(t => /lens|focallength|xmp|creator|artist|serial|datetime|timestamp/i.test(t.key)
    && t.value && t.value !== m.dateTaken && t.value !== m.software).slice(0, 8);
  const traces = join([m.dateTaken && 'Capture time ' + m.dateTaken, m.software && 'Software ' + compact(m.software),
    m.device && 'Device ' + m.device, m.gps && 'GPS ' + m.gps.latitude + ', ' + m.gps.longitude,
    m.thumbnail && 'EXIF preview ' + m.thumbnail.sizeBytes + ' bytes',
    ...extra.map(t => t.key + ' ' + compact(t.value)), ...e.filenameLeaks, e.filenameLeaks.length === 0 && e.captureMode, e.timezone]);
  const targets = [m.dateTaken && 'timestamp', m.software && compact(m.software) + ' software tag',
    m.device && 'device tags', m.gps && 'GPS coordinates', m.thumbnail && 'embedded preview',
    ...new Set(extra.map(t => t.key)), e.trailing && 'appended data', e.aiMarkers.length && 'marker blocks']
    .filter((text): text is string => Boolean(text));
  if (!targets.length && (risk.score || m.totalTagCount)) targets.push('embedded metadata');
  const action = join([targets.length && 'Sanitizer removes ' + new Intl.ListFormat('en').format(targets),
    (e.filenameLeaks.length || e.captureMode) && 'Enable filename scrubbing to replace the original name']);
  const note = action || (m.format === 'unknown' ? 'Inspection is limited to readable headers for this format'
    : e.jpeg ? 'Keep this JPEG to avoid another lossy compression pass'
    : 'Keep the current ' + m.format.toUpperCase() + ' encoding to avoid an additional export');
  const technical = [encoding(m, e), structure(m, e)].filter(Boolean).join('. ');
  return { verdict, paragraphs: [[verdict, traces].filter(Boolean).join(' '), technical, note + '.'] };
}
