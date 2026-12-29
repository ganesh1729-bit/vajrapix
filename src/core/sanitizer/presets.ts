import type { PresetConfig, PresetId } from '../../types/image';

export const DEFAULT_MATTE = '#ffffff';

export const SANITIZE_PRESETS: readonly PresetConfig[] = [
  {
    id: 'standard-clean',
    name: 'Standard Clean',
    tagline: 'Full resolution',
    description: 'Remove metadata and embedded previews at the original resolution.',
    options: { format: 'image/jpeg', quality: 0.95, backgroundColor: DEFAULT_MATTE },
  },
  {
    id: 'whatsapp-doc',
    name: 'WhatsApp Doc',
    tagline: 'High quality, zero EXIF',
    description:
      'Strips GPS, device model, and hidden thumbnails that survive when sending images as Documents.',
    options: {
      format: 'image/jpeg',
      quality: 0.92,
      resize: { maxWidth: 2560, maxHeight: 2560, maintainAspectRatio: true },
      backgroundColor: DEFAULT_MATTE,
    },
  },
  {
    id: 'public-social',
    name: 'Public Posting',
    tagline: 'Balanced size & sharp detail',
    description:
      'Resize photos for social feeds and remove embedded camera details.',
    options: {
      format: 'image/jpeg',
      quality: 0.9,
      resize: { maxWidth: 2048, maxHeight: 2048, maintainAspectRatio: true },
      backgroundColor: DEFAULT_MATTE,
    },
  },
  {
    id: 'email-safe',
    name: 'Email Safe',
    tagline: 'Compact & attachment-friendly',
    description:
      'Reduce attachment size and strip embedded metadata.',
    options: {
      format: 'image/jpeg',
      quality: 0.85,
      resize: { maxWidth: 1920, maxHeight: 1920, maintainAspectRatio: true },
      backgroundColor: DEFAULT_MATTE,
    },
  },
  {
    id: 'lossless-clean',
    name: 'Lossless Clean PNG',
    tagline: 'Original resolution, zero quality loss',
    description:
      'Keep original dimensions and encode the rendered pixels without lossy compression.',
    options: {
      format: 'image/png',
    },
  },
  {
    id: 'webp-tiny',
    name: 'WebP Ultra-Compact',
    tagline: 'Smallest file size for web',
    description:
      'Compress for the web while preserving transparency.',
    options: {
      format: 'image/webp',
      quality: 0.82,
      resize: { maxWidth: 1920, maxHeight: 1920, maintainAspectRatio: true },
    },
  },
] as const;

export function getPresetById(id: PresetId, sourceMime?: string): PresetConfig {
  const found = SANITIZE_PRESETS.find((p) => p.id === id);
  if (!found) {
    throw new Error(`Unknown sanitize preset: ${id}`);
  }
  if (id === 'standard-clean' && sourceMime === 'image/png') {
    return { ...found, options: { format: 'image/png' } };
  }
  return found;
}
