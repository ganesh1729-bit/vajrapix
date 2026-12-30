import type { DetectionOptions } from './aiImageDetector';
import type { ImageInput } from './runtime';
import type { AiDetectionResult } from '../../types/v3';

// Inspector previews identify the container only. Look for IPTC source-type
// declarations inside its binary payload without claiming signature verification.
export function assertionMarkers(input: ImageInput, { metadata, markers = [] }: DetectionOptions) {
  if (!(input instanceof ArrayBuffer) || !metadata) return markers;
  const bytes = new Uint8Array(input);
  const decoder = new TextDecoder('latin1');
  for (const { type, offset, length } of metadata.binaryChunks) {
    if (!['APP11', 'caBX', 'C2PA'].includes(type)) continue;
    const start = offset + (type === 'APP11' ? 4 : 8);
    const end = Math.min(start + length, bytes.length);
    for (let i = start; i < end; i += 65536) {
      const text = decoder.decode(bytes.subarray(i, Math.min(i + 65536 + 64, end)));
      if (/digitalSourceType\/(?:compositeWith)?trainedAlgorithmicMedia/i.test(text)) {
        return [...markers, 'C2PA trainedAlgorithmicMedia'];
      }
    }
  }
  return markers;
}

export function signals({ metadata, markers = [] }: DetectionOptions) {
  const found: AiDetectionResult['deterministicSignals'] = [];
  const generationKey = /^(?:software|creatortool|generator|parameters|prompt|workflow|digitalSourceType)$/i;
  const fields = [
    ...markers, metadata?.software ?? '',
    ...metadata?.entries.filter(e => generationKey.test(e.key)).map(e => e.key + ': ' + e.value) ?? [],
    ...Object.entries(metadata?.rawTags ?? {}).filter(([k]) => generationKey.test(k))
      .map(([k, v]) => k + ': ' + (typeof v === 'string' ? v : '')),
    ...metadata?.binaryChunks.filter(c => /^(?:parameters|prompt|workflow|software):/i.test(c.preview ?? ''))
      .map(c => c.preview ?? '') ?? [],
  ];
  const has = (pattern: RegExp) => fields.some(field => pattern.test(field));
  if (has(/trainedAlgorithmicMedia|compositeWithTrainedAlgorithmicMedia|c2pa.{0,40}\bai[- ]generated\b/i)) {
    found.push({ label: 'C2PA / IPTC AI assertion', indicates: 'ai', detail: 'Declared AI generation or compositing. Signature unverified.' });
  } else if (has(/\bc2pa\b|\bcaBX\b|jumbf/i)) {
    found.push({ label: 'C2PA container', indicates: 'neutral', detail: 'Presence alone does not identify AI generation.' });
  }
  if (has(/stable diffusion|comfyui|negative prompt:|^(?:(?:iTXt|tEXt|zTXt) )?(?:parameters|prompt|workflow)(?:[:\0=]|$)/i)) {
    found.push({ label: 'Stable Diffusion / ComfyUI', indicates: 'ai', detail: 'Generation parameters or a prompt/workflow field is present.' });
  }
  if (has(/midjourney|dall[- ]?e\b|firefly|novelai/i)) {
    found.push({ label: 'Generator trace', indicates: 'ai', detail: 'Metadata names a generative image tool.' });
  }
  if (metadata?.device || metadata?.entries.some(e => e.category === 'camera' || e.category === 'device')) {
    found.push({ label: 'Camera EXIF', indicates: 'camera', detail: 'Device or capture settings are present.' });
  }
  return found;
}
