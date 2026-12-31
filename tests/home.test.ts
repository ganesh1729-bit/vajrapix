import { createElement } from 'react';
import { renderToStaticMarkup as render } from 'react-dom/server';
import { statSync } from 'node:fs';
import { expect, it } from 'vitest';
import Home from '../src/features/home/Home';
import { Player } from '../src/features/home/Demos';
import { exhibits, poster, type Exhibit } from '../src/config/showcase';
import { GuideButton, GuideDialog, VisualGuide } from '../src/components/common/VisualGuide';

it('offers all seven workbenches with three steps and a local sample', () => {
  const html = render(createElement(Home));
  for (const label of ['Choose image', 'Watch Tools in Action', 'Verify in DevTools', 'href="/privacy"',
    'How Forensics &amp; AI Work', '0 bytes uploaded']) expect(html).toContain(label);
  expect(html.match(/Open Tool/g)).toHaveLength(7);
  expect(html).not.toMatch(/Built by|GaneshKagarwal/);
  expect(html.match(/Try with Sample Photo/g)).toHaveLength(7);
  expect(html.match(/<li /g)).toHaveLength(21);
  for (const id of Object.keys(exhibits) as Exhibit[]) {
    expect(html).toContain(poster(id));
    expect(statSync('public'+poster(id)).size).toBeLessThan(125000);
  }
  expect(html).toMatch(/object-\[50%_65%\][^>]*02-sanitizer.webp/);
  expect(html).toMatch(/object-\[50%_58%\][^>]*05-watermark.webp/);
});

it('exposes interactive guide topics and opens on the relevant illustration', () => {
  const html = render(createElement(VisualGuide));
  for (const name of ['ELA','JPEG','Clone','Noise','EXIF','C2PA','FFT','Depth','AI'])
    expect(html).toContain('>'+name+'</button>');
  expect(html).toContain('ELA illustration');
  expect(html).toContain('type="range"');
  const modal = render(createElement(GuideDialog, {ai:true, close: () => undefined}));
  expect(modal).toContain('<dialog aria-label="Visual Guide"');
  expect(modal).toContain('AI illustration');
  expect(render(createElement(GuideButton))).toContain('aria-haspopup="dialog"');
});

it('defers media and can switch to an interactive photo when playback fails', () => {
  const markup = render(createElement(Player, {id:'sanitizer'}));
  expect(markup).toContain('preload="none"');
  expect(markup).toContain('poster="/showcase/02-sanitizer.webp"');
  expect(markup).not.toContain('autoPlay');
  const fallback = render(createElement(Player, {id:'sanitizer',unavailable:true}));
  expect(fallback).not.toContain('<video');
  expect(fallback).toContain('Play animated preview');
  expect(fallback).toContain('02-sanitizer.webp');
});
