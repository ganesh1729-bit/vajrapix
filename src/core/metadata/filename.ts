import type { ParsedMetadata } from '../../types/metadata';

function utcTime(meta: ParsedMetadata): number | undefined {
  const { GPSDateStamp, GPSTimeStamp, OffsetTimeOriginal } = meta.rawTags;
  if (typeof GPSDateStamp === 'string' && GPSTimeStamp) {
    const time = Array.isArray(GPSTimeStamp) ? GPSTimeStamp : String(GPSTimeStamp).split(':');
    const date = Date.parse(GPSDateStamp.replaceAll(':', '-') + 'T00:00:00Z');
    if (time.length === 3 && Number.isFinite(date))
      return date + 1000*(Number(time[0])*3600 + Number(time[1])*60 + Number(time[2]));
  }
  let date = meta.dateTaken?.replace(/^(\d{4}):(\d\d):(\d\d) /, '$1-$2-$3T');
  if (!date) return;
  if (!/(Z|[+-]\d\d:\d\d)$/i.test(date) && typeof OffsetTimeOriginal === 'string') date += OffsetTimeOriginal;
  if (/(Z|[+-]\d\d:\d\d)$/i.test(date)) return Date.parse(date);
}

export function filenameEvidence(filename: string, meta: ParsedMetadata) {
  const filenameLeaks: string[] = [];
  const match = filename.match(/((?:19|20)\d{2})[-_]?(\d\d)[-_]?(\d\d)(?: at |[_ .-])(\d\d)[-:.]?(\d\d)[-:.]?(\d\d)/);
  const captureMode = [
    /(?:WhatsApp|[-_]WA\d{3,})/i.test(filename) && 'WhatsApp',
    /screen[-_ ]?shot/i.test(filename) && 'Screenshot',
    /^PXL[_-]/i.test(filename) && 'PXL',
    /[_-]HDR/i.test(filename) && 'HDR',
  ].filter(Boolean).join(' / ') || undefined;
  if (captureMode) filenameLeaks.push('Filename suggests ' + captureMode);
  if (/\b[\w.+-]+@[\w.-]+\.[a-z]{2,}/i.test(filename)) filenameLeaks.push('Possible email address');
  if (/^IMG_\d{4,5}\b/i.test(filename)) filenameLeaks.push('Image sequence number');
  if (!match) {
    if (/(?:19|20)\d{2}[-_]?[01]\d[-_]?[0-3]\d/.test(filename)) filenameLeaks.push('Date in filename');
    return { captureMode, filenameLeaks };
  }
  const local = match[1] + '-' + match[2] + '-' + match[3] + 'T' + match[4] + ':' + match[5] + ':' + match[6];
  filenameLeaks.push('Timestamp ' + local);
  const utc = utcTime(meta);
  let timezone: string | undefined;
  if (utc !== undefined && Number.isFinite(utc)) {
    const delta = (Date.parse(local + 'Z') - utc) / 60000;
    const minutes = Math.round(delta);
    if (minutes >= -720 && minutes <= 840 && minutes % 15 === 0 && Math.abs(delta - minutes) < 0.05) {
      const pad = (n: number) => String(Math.abs(n)).padStart(2, '0');
      timezone = 'UTC' + (minutes < 0 ? '-' : '+') + pad(Math.trunc(minutes / 60)) + ':' + pad(minutes % 60)
        + (minutes === 330 ? ' (consistent with IST)' : '') + ' inferred from filename and UTC metadata';
    }
  }
  return { captureMode, filenameLeaks, timezone };
}
