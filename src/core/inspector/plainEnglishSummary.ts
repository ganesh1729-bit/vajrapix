import type { BinaryEvidence, ParsedMetadata, PrivacyRiskReport } from '../../types/metadata';

function provenance(m: ParsedMetadata, e: BinaryEvidence) {
  if (m.device || m.gps) return 'These tags alone cannot confirm an original capture.';
  if (m.format === 'unknown') return 'Limited format support makes the file’s history uncertain.';
  if (/Google|Skia/i.test(e.encoder ?? ''))
    return 'A Google or Skia marker suggests a processed copy that may have lost its camera tags.';
  if (/WhatsApp|Meta marker/i.test(e.encoder ?? ''))
    return 'A messaging or social media marker suggests a shared copy.';
  if (e.jpeg && (e.jpeg.frame?.startsWith('SOF2') || (e.jpeg.quality ?? 100) <= 90))
    return 'Compression is consistent with a web or messaging export, but does not identify an app.';
  return 'These details may have been removed or never recorded.';
}

export function plainEnglishSummary(m: ParsedMetadata, e: BinaryEvidence, risk: PrivacyRiskReport) {
  const origin = provenance(m, e);
  const fields = m.device && m.gps ? 'Camera and GPS details' : m.device ? 'Device details' : 'GPS coordinates';
  const verdict = m.format === 'unknown' && !m.device && !m.gps ? origin
    : (m.device || m.gps ? fields + ' remain in the file. ' : 'No camera model or GPS coordinates found. ') + origin;
  const personal = [
    m.gps ? 'GPS coordinates that can pinpoint a location' : '',
    m.device ? 'the device model (' + m.device + ')' : '',
    m.dateTaken ? 'a capture date' : '',
    m.thumbnail ? 'a hidden thumbnail that may show cropped areas' : '',
    m.entries.some(tag => /serial|owner|artist|author/i.test(tag.key)) ? 'possible author or serial number details' : '',
  ].filter(Boolean);
  const list = new Intl.ListFormat('en', { type: 'conjunction' });
  const exposure = [
    personal.length ? 'The file includes ' + list.format(personal) + '.' : '',
    !m.device && !m.gps ? 'No camera model or GPS coordinates were found.'
      : !m.gps ? 'No GPS coordinates were found.' : !m.device ? 'No camera model was found.' : '',
    !m.thumbnail && 'No embedded EXIF preview was found.',
  ].filter(Boolean).join(' ');
  const j = e.jpeg;
  const frame = j?.frame?.startsWith('SOF2') ? 'Progressive JPEGs load in passes.'
    : j?.frame?.startsWith('SOF0') ? 'This is a baseline JPEG, a common format for cameras and apps.' : '';
  const quality = j?.quality ? 'The compression tables ' + (j.standard
    ? 'match the standard JPEG setting of about ' : 'are custom, roughly equivalent to a quality setting of ') + j.quality + '%.' : '';
  const traces = [...e.aiMarkers, ...(e.auxiliary ?? [])];
  const structure = m.format === 'png' ? 'This PNG stores pixels losslessly, but it could be an export of a compressed photo.'
    : m.format === 'webp' ? 'This WebP file may be a web export. The format alone cannot identify the editor.'
    : m.format === 'unknown' ? '' : 'JPEG compression alone cannot prove an edit.';
  const history = [frame || structure, quality, origin,
    m.software && 'The software tag names ' + m.software.slice(0, 100) + '.',
    traces.length && 'Unverified clues include ' + traces.join(', ') + '.'].filter(Boolean).join(' ');
  const needsCleaning = personal.length || m.totalTagCount || risk.score || e.trailing || traces.length;
  const advice = [
    needsCleaning ? 'Run Sanitizer and check the clean report before sharing.'
      : m.format === 'unknown' ? 'Check the file in a compatible viewer before sharing.'
      : 'The metadata looks low risk for sharing.',
    e.filenameLeaks.length && 'Rename the file to remove identifying details.',
    'Check the picture itself for faces, addresses or documents. Black out anything private.',
  ].filter(Boolean).join(' ');
  return { verdict, paragraphs: [exposure, history, advice] };
}
