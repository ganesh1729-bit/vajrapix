import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

it('ships an editable poster and a 1200×630 PNG under 250 KB', () => {
  expect(readFileSync('public/social.svg', 'utf8')).toContain('viewBox="0 0 1200 630"');
  const png = readFileSync('public/social.png');
  expect(png.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 630]);
  expect(png.length).toBeLessThan(250_000);
});

it('uses the published poster for Open Graph and Twitter previews', () => {
  const tags = readFileSync('index.html', 'utf8').match(/<meta\b[^>]*>/gi) ?? [];
  for (const attribute of ['property="og:image"', 'name="twitter:image"']) {
    const tag = tags.find(meta => meta.includes(attribute));
    expect(tag).toContain('content="https://vajrapix.agarwalganeshjindal825.workers.dev/social.png"');
  }
});
