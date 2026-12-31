export const exhibits = {
  inspector: ['01-inspector', 'Downtown avenue', 'Inspector & Graph', 'Demo tags', 'Open the avenue photo', 'Spot the demo GPS tag', 'Follow the clues in Graph & Map'],
  sanitizer: ['02-sanitizer', 'BMW in traffic', 'Sanitizer & Redact', 'Blackout', 'Find the BMW', 'Cover the plate in Redact Pixels', 'Apply and save a clean PNG'],
  forensics: ['03-forensics', 'Neon alley', 'Forensics & Depth', 'Copy-move', 'Zoom into the alley', 'Select Clone Detector', 'Compare the two signs'],
  ai: ['04-ai-detect', 'Portrait in a greenhouse', 'AI Detection', 'Center crop', 'Pick a detector', 'Scan the portrait locally', 'Compare crop and frame scores'],
  watermark: ['05-watermark', 'Studio still life', 'Watermark', 'Signature', 'Frame your still life', 'Place your logo or hide text', 'Save hidden marks as PNG'],
  convert: ['01-inspector', 'Downtown avenue', 'Convert & Compress', 'WebP', 'Queue your photos', 'Choose a target size', 'Download one image or a ZIP'],
  vault: ['06-vault', 'Circuit board', 'Encrypted Vault (.vj)', 'Locked', 'Choose a photo to protect', 'Set a password', 'Lock and download your .vj'],
} as const;

export type Exhibit = keyof typeof exhibits;
export const poster = (id: Exhibit) => '/showcase/' + exhibits[id][0] + '.webp';
export const framing = (id: Exhibit) => id === 'sanitizer' ? 'object-[50%_65%]' :
  id === 'watermark' ? 'object-[50%_58%]' : 'object-center';
