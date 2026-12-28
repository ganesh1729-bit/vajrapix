import type { PresetConfig, PresetId } from '../../types/image';

export const SANITIZE_PRESETS: readonly PresetConfig[] = [
  {
    id: 'whatsapp-doc',
    name: 'WhatsApp Doc / Telegram File',
    tagline: 'High quality, zero EXIF',
    description:
      'Strips GPS, device model, and hidden thumbnails that survive when sending images as Documents.',
    options: {
      format: 'image/jpeg',
      quality: 0.92,
      resize: { maxWidth: 2560, maxHeight: 2560, maintainAspectRatio: true },
      backgroundColor: '#ffffff',
    },
  },
  {
    id: 'public-social',
    name: 'Public Posting (X / Reddit / Forums)',
    tagline: 'Balanced size & sharp detail',
    description:
      'Re-encodes clean pixels at 2048px max dimension with zero camera fingerprint.',
    options: {
      format: 'image/jpeg',
      quality: 0.9,
      resize: { maxWidth: 2048, maxHeight: 2048, maintainAspectRatio: true },
      backgroundColor: '#ffffff',
    },
  },
  {
    id: 'email-safe',
    name: 'Email Attachment Safe',
    tagline: 'Compact & attachment-friendly',
    description:
      'Removes all metadata (which email clients never strip) and shrinks large camera files.',
    options: {
      format: 'image/jpeg',
      quality: 0.85,
      resize: { maxWidth: 1920, maxHeight: 1920, maintainAspectRatio: true },
      backgroundColor: '#ffffff',
    },
  },
  {
    id: 'lossless-clean',
    name: 'Lossless Clean PNG',
    tagline: 'Original resolution, zero quality loss',
    description:
      'Keeps every pixel identical (ideal for screenshots or LSB watermarks) while erasing all binary headers.',
    options: {
      format: 'image/png',
    },
  },
  {
    id: 'webp-tiny',
    name: 'WebP Ultra-Compact',
    tagline: 'Smallest file size for web',
    description:
      'Modern WebP compression with clean headers—typically 40–70% smaller than JPEG.',
    options: {
      format: 'image/webp',
      quality: 0.82,
      resize: { maxWidth: 1920, maxHeight: 1920, maintainAspectRatio: true },
    },
  },
] as const;

export function getPresetById(id: PresetId): PresetConfig {
  const found = SANITIZE_PRESETS.find((p) => p.id === id);
  if (!found) {
    throw new Error(`Unknown sanitize preset: ${id}`);
  }
  return found;
}
