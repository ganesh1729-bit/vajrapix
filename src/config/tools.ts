import { ArrowRightLeft, BrainCircuit, Eraser, House, Mail, MapPinned, ScanEye,
  SearchCode, Settings, ShieldCheck, Stamp, Vault, type LucideIcon } from 'lucide-react';

interface Entry {
  id: string;
  label: string;
  route: string;
  shortDescription: string;
  keywords: string;
  category: 'Tools' | 'Pages';
  color: string;
  icon: LucideIcon;
}

export const tools = [
  { id: 'home', label: 'Home', route: '/', category: 'Pages', color: 'text-ink-primary', icon: House,
    shortDescription: 'Open an image or try a sample', keywords: 'start demo landing' },
  { id: 'inspector', label: 'Inspector', route: '/inspector', category: 'Tools', color: 'text-blue-600', icon: SearchCode,
    shortDescription: 'Check metadata and privacy risks', keywords: 'exif gps overview thumbnail tags camera' },
  { id: 'ai', label: 'AI Detection', route: '/inspector/ai', category: 'Tools', color: 'text-violet-600', icon: BrainCircuit,
    shortDescription: 'Check for signs of AI generation', keywords: 'inspector synthetic classifier' },
  { id: 'graph', label: 'Graph & Map', route: '/inspector/graph', category: 'Tools', color: 'text-teal-600', icon: MapPinned,
    shortDescription: 'Trace image history and location', keywords: 'inspector provenance evidence gps' },
  { id: 'sanitizer', label: 'Sanitizer & Redact', route: '/sanitizer', category: 'Tools', color: 'text-emerald-600', icon: Eraser,
    shortDescription: 'Remove metadata or cover sensitive details', keywords: 'clean strip exif pii ocr batch' },
  { id: 'forensics', label: 'Forensics & Depth', route: '/forensics', category: 'Tools', color: 'text-orange-600', icon: ScanEye,
    shortDescription: 'Examine pixels, edits and depth maps', keywords: 'ela fft bit plane levels clahe channels' },
  { id: 'watermark', label: 'Watermark', route: '/watermark', category: 'Tools', color: 'text-pink-600', icon: Stamp,
    shortDescription: 'Add a logo or read a hidden message', keywords: 'lsb steganography invisible visible text embed decode' },
  { id: 'convert', label: 'Convert & Compress', route: '/convert', category: 'Tools', color: 'text-sky-600', icon: ArrowRightLeft,
    shortDescription: 'Change format, dimensions or file size', keywords: 'resize jpeg png webp export batch' },
  { id: 'vault', label: 'Encrypted Vault', route: '/vault', category: 'Tools', color: 'text-amber-600', icon: Vault,
    shortDescription: 'Lock or unlock a private image', keywords: 'decrypt password biometric vj' },
  { id: 'contact', label: 'Contact', route: '/contact', category: 'Pages', color: 'text-rose-600', icon: Mail,
    shortDescription: 'Report a bug or request a tool', keywords: 'help feedback email github' },
  { id: 'privacy', label: 'Privacy', route: '/privacy', category: 'Pages', color: 'text-cyan-600', icon: ShieldCheck,
    shortDescription: 'See how local processing works', keywords: 'network uploads capabilities offline' },
  { id: 'settings', label: 'Settings', route: '/settings', category: 'Pages', color: 'text-slate-600', icon: Settings,
    shortDescription: 'Manage appearance and AI models', keywords: 'theme dark light sidebar preferences cache layers' },
] as const satisfies readonly Entry[];

export type PageId = typeof tools[number]['id'];
export const tool = (id: PageId) => tools.find(item => item.id === id)!;

export function searchTools(query: string, translate?: (value: string) => string) {
  const terms = query.trim().toLowerCase().split(/\s+/);
  return tools.filter(item => {
    const index = [translate?.(item.label), translate?.(item.shortDescription), item.label, item.keywords, item.route, item.shortDescription, item.category].join(' ').toLowerCase();
    return terms.every(term => index.includes(term));
  });
}
