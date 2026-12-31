import { createElement } from 'react';
import { renderToStaticMarkup as render } from 'react-dom/server';
import { existsSync, readFileSync } from 'node:fs';
import { expect, it, vi } from 'vitest';
import { MODEL_PRESETS, loadAiModelPreferences } from '../src/core/ai/modelRegistry';
import { ModelSettings } from '../src/components/common/AiModelsDrawer';
import { PrivacyView } from '../src/features/pages/PrivacyView';
import Home from '../src/features/home/Home';

it('alternates seven local photo previews and retires the synthetic demo', () => {
  const html = render(createElement(Home));
  expect(html).not.toMatch(/sample leaky image/i);
  for (const file of ['src/utils/sampleImage.ts', 'src/components/common/SampleButton.tsx'])
    expect(existsSync(file)).toBe(false);
  expect(Array.from(html.matchAll(/data-photo-side="(\w+)"/g), m => m[1]))
    .toEqual(['left','right','left','right','left','right','left']);
  expect(html.match(/Before · Preview/g)).toHaveLength(7);
});

it('offers three detectors and repairs a retired preset without changing other tasks', () => {
  const models = MODEL_PRESETS.filter(m => m.task === 'ai-detect');
  expect(models.map(m => m.name)).toEqual(['CommunityForensics ViT-384', 'SMOGY Swin', 'Deepfake Face v2']);
  const html = render(createElement(ModelSettings));
  for (const m of models) expect(html).toContain(m.name);
  expect(html).not.toContain('Distilled ViT');
  let data = JSON.stringify({ selectedPresetIds: { 'ai-detect': 'distilled-vit', depth: 'depth-anything-v2-small' } });
  vi.stubGlobal('localStorage', { getItem: () => data, setItem: (_: string, value: string) => { data = value; } });
  try {
    const prefs = loadAiModelPreferences();
    expect(prefs.selectedPresetIds).toEqual({ 'ai-detect': 'community-forensics', depth: 'depth-anything-v2-small' });
    expect(JSON.parse(data)).toEqual(prefs);
  } finally { vi.unstubAllGlobals(); }
});

it('renders the shared engineering guide with tables, diagnostics and verification controls', () => {
  const doc = readFileSync('docs/PRIVACY.md', 'utf8');
  const html = render(createElement(PrivacyView));
  for (const [,title] of doc.matchAll(/^## (.+)$/gm)) expect(html).toContain(title);
  expect(html.match(/<table /g)).toHaveLength(3);
  for (const label of ['Browser Capabilities','-domain:localhost','Copy filter','Clear All Cached Models',
    'Argon2id','verifyTrust: false','Cloudflare Workers','X25519','WebAuthn PRF']) expect(html).toContain(label);
});
