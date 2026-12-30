import type { InspectResult } from '../../types/metadata';
import type { FileJourneyHop } from '../../types/v3';

type Event = Omit<FileJourneyHop, 'step'>;
const decoder = new TextDecoder();
const limit = 64;

function text(value: unknown) {
  return typeof value === 'string' && value.length <= 256 && !/[\p{C}<>�]/u.test(value) ? value.trim() : '';
}

export function recordedDevice({ metadata: m }: InspectResult) {
  return text(m.device) || [text(m.rawTags.Make), text(m.rawTags.Model)].filter(Boolean).join(' ');
}

function history(xml: string, events: Event[]) {
  // Tokenize once without expanding entities, resolving URLs or backtracking
  // across tags. Only complete list items inside a closed history count.
  let pending: Event[] | undefined;
  let item: Record<string, string> | undefined;
  const elements: string[] = [];
  for (const match of xml.matchAll(/<[^<>]{1,8192}>/g)) {
    const tag = match[0];
    if (pending) {
      const name = /^<\/?([\w:.-]+)/.exec(tag)?.[1];
      if (!name || elements.length > 64) return;
      if (tag.startsWith('</')) {
        if (elements.pop() !== name) return;
      } else if (!tag.endsWith('/>')) elements.push(name);
    }
    if (/^<xmpMM:History(?:\s|>)/.test(tag)) {
      if (pending || tag.endsWith('/>')) return;
      elements.push('xmpMM:History');
      pending = [];
      item = undefined;
    } else if (pending && tag === '</xmpMM:History>') {
      events.push(...pending);
      pending = undefined;
      if (events.length >= limit) return;
    } else if (pending && events.length + pending.length < limit) {
      if (/^<rdf:li(?:\s|>)/.test(tag)) item = {};
      if (!item) continue;
      for (const [, key, , value] of tag.matchAll(/\bstEvt:(action|softwareAgent|when)\s*=\s*(["'])([^"'<>]{1,256})\2/g)) {
        item[key!] = text(value);
      }
      const field = /^<stEvt:(action|softwareAgent|when)>$/.exec(tag)?.[1];
      if (field) {
        const start = match.index + tag.length;
        const end = xml.indexOf('<', start);
        if (end >= start && end - start <= 256 && xml.startsWith('</stEvt:' + field + '>', end))
          item[field] = text(xml.slice(start, end));
      }
      if (tag === '</rdf:li>' || (/^<rdf:li\s/.test(tag) && tag.endsWith('/>'))) {
        const { action, softwareAgent, when } = item;
        if (action || softwareAgent) pending.push({
          stage: 'edit', title: action || 'History entry', actor: softwareAgent || 'Agent unspecified',
          medium: 'XMP', timestamp: when || undefined, confidence: 'verified',
          evidence: ['xmpMM:History', action, softwareAgent, when].filter((v): v is string => !!v),
        });
        item = undefined;
      }
    }
  }
}

// Definite-length CBOR subset for C2PA action assertions. Reject unsupported
// forms and incomplete values instead of guessing at strings in binary data.
function readCbor(data: Uint8Array): unknown {
  let cursor = 0;
  let budget = 4096;
  function byte() {
    if (cursor >= data.length) throw new RangeError();
    return data[cursor++]!;
  }
  function read(depth: number): unknown {
    if (depth > 16 || --budget < 0) throw new RangeError();
    const header = byte();
    const major = header >> 5;
    const size = header & 31;
    if (size > 27) throw new RangeError();
    let n = size;
    if (size >= 24) {
      n = 0;
      for (let i = 0; i < 2 ** (size - 24); i++) n = n * 256 + byte();
    }
    if (major === 6) return read(depth + 1);
    if (major === 2 || major === 3) {
      if (n > data.length - cursor) throw new RangeError();
      cursor += n;
      return major === 3 ? decoder.decode(data.subarray(cursor - n, cursor)) : null;
    }
    if (major === 4 || major === 5) {
      if (n > budget) throw new RangeError();
      if (major === 4) return Array.from({ length: n }, () => read(depth + 1));
      const obj: Record<string, unknown> = Object.create(null);
      for (let i = 0; i < n; i++) {
        const key = read(depth + 1);
        const value = read(depth + 1);
        if (typeof key === 'string') obj[key] = value;
      }
      return obj;
    }
    return null;
  }
  const result = read(0);
  return cursor === data.length ? result : null;
}

function assertions(bytes: Uint8Array, events: Event[]) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  // JUMBF description boxes carry a 16-byte UUID, flags and a terminated
  // label. Read only the immediately following, fully bounded content box.
  for (let i = 12; i + 25 < bytes.length && events.length < limit; i++) {
    if (bytes[i] !== 106 || view.getUint32(i) !== 0x6a756d64) continue; // jumd
    if (view.getUint32(i - 8) !== 0x6a756d62 || !(bytes[i + 20]! & 2)) continue; // jumb, label present
    const parentEnd = i - 12 + view.getUint32(i - 12);
    if (parentEnd > bytes.length) continue;
    const next = i - 4 + view.getUint32(i - 4);
    if (next < i + 22 || next + 8 > bytes.length) continue;
    const field = bytes.subarray(i + 21, Math.min(next, i + 54));
    const terminator = field.indexOf(0);
    if (terminator < 0) continue;
    const label = decoder.decode(field.subarray(0, terminator));
    if (!/^c2pa\.actions(?:\.v\d+)?(?:__\d+)?$/.test(label)) continue;
    const end = next + view.getUint32(next);
    if (end <= next + 8 || end > parentEnd || end - next > 262144) continue;
    const type = decoder.decode(bytes.subarray(next + 4, next + 8));
    const payload = bytes.subarray(next + 8, end);
    i = end - 1;
    try {
      const parsed: unknown = type === 'cbor' ? readCbor(payload)
        : type === 'json' ? JSON.parse(decoder.decode(payload)) : null;
      if (!parsed || typeof parsed !== 'object' || !('actions' in parsed) || !Array.isArray(parsed.actions)) continue;
      for (const record of parsed.actions as unknown[]) {
        if (events.length >= limit) break;
        if (!record || typeof record !== 'object' || !('action' in record)) continue;
        const action = text(record.action);
        if (!action) continue;
        const agent = 'softwareAgent' in record ? record.softwareAgent : null;
        const actor = text(agent && typeof agent === 'object' && 'name' in agent ? agent.name : agent);
        const source = 'digitalSourceType' in record ? text(record.digitalSourceType) : '';
        events.push({
          stage: 'edit', title: 'C2PA assertion · ' + action, medium: 'C2PA / JUMBF',
          actor: actor || 'Agent unspecified', confidence: 'verified',
          timestamp: 'when' in record ? text(record.when) || undefined : undefined,
          evidence: [label, action, actor, source, 'Signature not checked'].filter(Boolean),
        });
      }
    } catch { /* Corrupt or unsupported assertion. Continue with the next box. */ }
  }
}

function embedded(bytes: Uint8Array, result: InspectResult, events: Event[]) {
  const chunks = result.metadata.binaryChunks;
  let remaining = 4 * 1024 * 1024;
  function scan(data: Uint8Array, xml: boolean, jumb: boolean) {
    remaining -= data.length;
    if (xml) {
      const packet = decoder.decode(data);
      if (packet.includes('<xmpMM:History') && !/<!--|<!\[CDATA\[/.test(packet)) history(packet, events);
    }
    if (jumb) assertions(data, events);
  }
  for (const { type, offset, length } of chunks) {
    if (remaining <= 0 || events.length >= limit) break;
    const xml = /^(APP1\b|XMP |iTXt)/.test(type);
    const jumb = /^(APP11\b|caBX|C2PA)/.test(type);
    if (!xml && !jumb) continue;
    const start = offset + (type.startsWith('APP') ? 4 : 8);
    const data = bytes.subarray(start, start + Math.min(length, remaining));
    if (data.length !== length) continue;
    const header = decoder.decode(data.subarray(0, 30));
    if (type === 'iTXt' && !header.startsWith('XML:com.adobe.xmp\0')) continue;
    if (type.startsWith('APP1') && xml && !header.startsWith('http://ns.adobe.com/xap/1.0/\0')) continue;
    if (type.startsWith('APP11') && !header.startsWith('JP')) continue;
    scan(data, xml, jumb);
  }
}

function platform({ filename, metadata: m, evidence: e, stats }: InspectResult): Event | undefined {
  const software = text(m.software) || text(m.rawTags.Software) || text(m.rawTags.CreatorTool);
  const clues = [software && 'Software: ' + software].filter(Boolean);
  const marker = /\b(Google Photos|Google|Skia|WhatsApp|Instagram|Facebook|FBMD|Photoshop|ImageIO|iOS|Android)\b/i;
  for (const { type, preview } of m.binaryChunks) {
    if (!/^(APP0\b|APP13\b|COM\b)/.test(type)) continue;
    const hit = marker.exec(preview?.slice(0, 256) ?? '')?.[0];
    if (hit) clues.push(type + ' marker: ' + hit);
    if (clues.length >= 4) break;
  }
  const encoder = text(e.encoder);
  if (encoder && !/No distinctive|uncertain|shared by many/.test(encoder)) clues.push(encoder);
  const jpeg = e.jpeg;
  const size = stats && Math.max(stats.width, stats.height);
  const wa = /^(?:IMG-\d{8}-WA\d{4}|WhatsApp Image)\b/i.exec(filename)?.[0];
  if (wa) clues.push('Filename: ' + wa);
  if (jpeg?.standard === false) clues.push('Custom JPEG quantization tables');
  if (jpeg?.quality) clues.push('Estimated JPEG quality ' + jpeg.quality);
  if (size) clues.push('Long edge ' + size + ' px');
  const markers = clues.join(' ');
  const direct = markers.replace('WhatsApp / Meta marker', '').replace('ImageIO possible', '');
  const shared = /\b(WhatsApp|Instagram|Facebook)\b/i.exec(direct)?.[0];
  const sharing = wa || shared || /Meta marker|FBMD/i.test(markers);
  const actor = wa ? 'WhatsApp' : shared || (sharing ? 'Meta apps'
    : /\b(Google Photos|Photoshop|Lightroom|ImageIO|Android|iOS)\b/i.exec(direct)?.[0]
      || (/Google|Skia/i.test(markers) && (jpeg?.standard === false || !m.device) ? 'Google / Skia'
        : /Apple/i.test(markers) && jpeg?.standard === false ? 'Apple / ImageIO' : ''));
  if (!actor) return;
  return {
    stage: sharing ? 'share-inferred' : 'reencode', actor, confidence: 'inferred',
    title: sharing ? 'Possible sharing' : 'Possible re-encoding', medium: m.format.toUpperCase(), evidence: clues,
  };
}

export function buildFileJourney(buffer: ArrayBuffer | Uint8Array, result: InspectResult): FileJourneyHop[] {
  const { metadata: m, evidence, stats, risk } = result;
  const events: Event[] = [];
  const device = recordedDevice(result);
  const timestamp = text(m.rawTags.DateTimeOriginal) ||
    (!m.rawTags.ModifyDate && !m.rawTags.CreateDate ? text(m.dateTaken) : '');
  if (device || timestamp) {
    const hdr = evidence.auxiliary?.find(value => /HDR|gain map/i.test(value));
    events.push({
      stage: 'capture', title: 'Recorded capture', medium: 'Camera metadata', confidence: 'verified',
      actor: device || 'Device unspecified', timestamp: timestamp || undefined,
      evidence: [device, timestamp, text(m.rawTags.LensModel), text(hdr)].filter(Boolean),
    });
  }
  embedded(buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer), result, events);
  const inferred = platform(result);
  if (inferred && !events.some(event => event.stage === 'edit' &&
    event.actor.toLowerCase().includes(inferred.actor.toLowerCase()))) events.push(inferred);
  events.push({
    stage: 'current', title: 'Current file', medium: m.format.toUpperCase(), actor: result.filename,
    confidence: 'verified', evidence: [
      m.format.toUpperCase(), stats ? stats.width + ' × ' + stats.height + ' px' : 'Dimensions unavailable',
      m.fileSizeBytes + ' bytes', risk.findings.length + ' surviving privacy findings',
    ],
  });
  return events.map((event, i) => ({ ...event, step: i + 1 }));
}
