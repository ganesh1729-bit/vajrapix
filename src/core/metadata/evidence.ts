import type { BinaryEvidence, ParsedMetadata } from '../../types/metadata';
import { jpegProfile } from '../binary/jpegProfile';
import { filenameEvidence } from './filename';

function classifyTail(bytes: Uint8Array, offset: number) {
  const sample = bytes.subarray(offset, offset + 24);
  const hex = Array.from(sample, b => b.toString(16).padStart(2, '0')).join(' ');
  const ascii = Array.from(sample, b => b >= 32 && b < 127 ? String.fromCharCode(b) : '.').join('');
  const kind = ascii.slice(4, 8) === 'ftyp' ? 'MP4 / ISO media · possible Motion Photo'
    : /^50 4b (03 04|05 06|07 08)/.test(hex) ? 'ZIP archive'
    : ascii.startsWith('Rar!') ? 'RAR archive' : hex.startsWith('37 7a bc af') ? '7-Zip archive'
    : hex.startsWith('ff d8 ff') ? 'JPEG · possible HDR gain map'
    : 'Unknown appended payload';
  return { offset, bytes: bytes.length - offset, kind, ascii, hex };
}

function anatomy(meta: ParsedMetadata) {
  const sizes: Record<string, number> = { Header: meta.fileSizeBytes, EXIF: 0, XMP: 0, ICC: 0, Metadata: 0, Scan: 0, Trailing: 0 };
  for (const { type, length, preview, isPrivacyMetadata } of meta.binaryChunks) {
    const label = type === 'Trailing' ? 'Trailing'
      : /^(SOS|IDAT|fdAT|VP8 |VP8L|ANMF)/.test(type) ? 'Scan'
      : /^XMP/.test(type) || /^(http:\/\/ns.adobe.com\/x|XML:com.adobe.xmp)/.test(preview ?? '') ? 'XMP'
      : /^(EXIF|eXIf)/.test(type) || preview?.startsWith('Exif') ? 'EXIF'
      : /^(ICCP|iCCP)/.test(type) || preview?.startsWith('ICC_PROFILE') ? 'ICC'
      : isPrivacyMetadata ? 'Metadata' : 'Header';
    if (label === 'Header') continue;
    const count = Math.min(length, sizes.Header!);
    sizes[label] = sizes[label]! + count;
    sizes.Header = sizes.Header! - count;
  }
  return Object.entries(sizes).map(([label, bytes]) => ({ label, bytes })).filter(i => i.bytes);
}

function fingerprint(meta: ParsedMetadata, jpeg?: BinaryEvidence['jpeg']) {
  const clues = [meta.device, meta.software, ...meta.binaryChunks
    .filter(c => c.type.startsWith('APP') || c.type.startsWith('COM'))
    .map(c => c.preview?.slice(0, 120))].join(' ');
  if (/photoshop/i.test(clues)) return 'Adobe Photoshop marker';
  if (/WhatsApp|Facebook|FBMD|Instagram/i.test(clues)) return 'WhatsApp / Meta marker';
  if (/ImageIO|Apple|iPhone/i.test(clues)) return 'Apple source · ImageIO possible';
  if (/Google|Skia|Pixel \d/i.test(clues)) return 'Google source · Skia possible';
  if (meta.device && !meta.software) return 'Camera metadata present · original capture possible';
  if (jpeg?.standard) return 'IJG standard tables · shared by many encoders';
  if (jpeg?.quality) return 'Custom quantization · encoder uncertain';
  return meta.software || 'No distinctive encoder signature';
}

export function buildEvidence(buffer: ArrayBuffer, filename: string, metadata: ParsedMetadata): BinaryEvidence {
  const bytes = new Uint8Array(buffer);
  const chunks = metadata.binaryChunks;
  const jpeg = metadata.format === 'jpeg' ? jpegProfile(bytes, chunks) : undefined;
  const tail = chunks.find(c => c.type === 'Trailing');
  const aiMarkers = new Set<string>();
  const auxiliary = new Set<string>();
  let colorProfile: string | undefined;
  const description = Object.entries(metadata.rawTags).find(([key]) => /^icc\.(ProfileDescription|desc)$/i.test(key))?.[1];
  for (const {type, preview, offset, length} of chunks) {
    const text = preview ?? '';
    if (/^(iCCP|ICCP)$/.test(type) || text.startsWith('ICC_PROFILE')) {
      const start = offset + (type === 'ICCP' ? 8 : 4);
      const header = type === 'iCCP' ? text : new TextDecoder().decode(bytes.subarray(start, start + Math.min(length, 8192)));
      const names = (header.replaceAll('\0', '') + ' ' + description);
      colorProfile = /display[ _-]?p3/i.test(names) ? 'Display P3' : /srgb/i.test(names) ? 'sRGB'
        : colorProfile ?? (typeof description === 'string' ? description : 'Embedded ICC profile');
    }
    if (/^APP2\b/.test(type) && /^MPF\b/.test(text)) auxiliary.add('MPF auxiliary images (also used by Apple)');
    const xmp = /^APP1\b|^XMP /.test(type) || (type === 'iTXt' && text.startsWith('XML:com.adobe.xmp: '));
    if (xmp && /hdrgm:|hdr-gain-map|:GainMap\b|Semantic=["']GainMap["']/i.test(text)) {
      auxiliary.add('HDR gain map / Google Ultra HDR marker');
    }
    if (/Adobe (Photoshop|Lightroom|Camera Raw)|xmpMM:History|crs:HasSettings/i.test(text))
      aiMarkers.add('Adobe / XMP editing trace');
    if (/^(parameters|workflow|prompt|software|generator):/i.test(text)) {
      if (/^parameters:|stable diffusion|negative prompt:/i.test(text)) aiMarkers.add('Stable Diffusion parameters');
      if (/^(workflow|prompt):|comfyui/i.test(text)) aiMarkers.add('ComfyUI-style prompt / workflow');
      if (/midjourney/i.test(text)) aiMarkers.add('Midjourney');
      if (/novelai/i.test(text)) aiMarkers.add('NovelAI');
    }
    if (type === 'caBX' || type === 'C2PA' || /c2pa|jumb/i.test(text)) aiMarkers.add('C2PA / JUMBF marker · unverified');
  }
  return {
    jpeg, colorProfile, auxiliary: [...auxiliary], encoder: fingerprint(metadata, jpeg),
    trailing: tail && classifyTail(bytes, tail.offset),
    anatomy: anatomy(metadata), aiMarkers: [...aiMarkers],
    ...filenameEvidence(filename, metadata),
  };
}
