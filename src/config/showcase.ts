export const exhibits = {
  inspector: ['01-inspector', 'Downtown avenue', 'Inspector & Graph', 'Demo tags', 'Open a photo', 'Find private tags', 'Trace their source in Graph & Map'],
  sanitizer: ['02-sanitizer', 'BMW in traffic', 'Sanitizer & Redact', 'Blackout', 'Load the photo', 'Cover the plate in Redact Pixels', 'Apply and save a clean PNG'],
  forensics: ['03-forensics', 'Neon alley', 'Forensics & Depth', 'Copy-move', 'Open the alley', 'Select Clone Detector', 'Compare the two signs'],
  ai: ['04-ai-detect', 'Portrait in a greenhouse', 'AI Detection', 'Center crop', 'Choose a model', 'Run the local scan', 'Compare crop and frame scores'],
  watermark: ['05-watermark', 'Studio still life', 'Watermark', 'Signature', 'Pick a photo', 'Place your logo or hide text', 'Save hidden marks as PNG'],
  convert: ['01-inspector', 'Downtown avenue', 'Convert & Compress', 'WebP', 'Add files', 'Choose a target size', 'Download one image or a ZIP'],
  vault: ['06-vault', 'Circuit board', 'Encrypted Vault (.vj)', 'Locked', 'Open an image', 'Set a password', 'Lock and download your .vj'],
} as const;

export type Exhibit = keyof typeof exhibits;
export const poster = (id: Exhibit) => '/showcase/' + exhibits[id][0] + '.webp';
export const framing = (id: Exhibit) => id === 'sanitizer' ? 'object-[50%_65%]' :
  id === 'watermark' ? 'object-[50%_58%]' : 'object-center';
