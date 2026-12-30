import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import { readTools, updateTools, UtilityFooter } from '../src/components/layout/ToolLinks';
import { scrubIndex } from '../src/components/common/LayerJogWheel';
import { ContactView } from '../src/features/pages/ContactView';

it('persists five distinct recent tools and independent pinned tools', () => {
  const storage = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: storage.get.bind(storage), setItem: storage.set.bind(storage) });
  try {
    for (const id of ['inspector','graph','ai','vault','convert','sanitizer','graph','home'] as const)
      updateTools('recent', readTools('recent'), id);
    expect(readTools('recent')).toEqual(['graph','sanitizer','convert','vault','ai']);
    updateTools('favorites', [], 'vault');
    expect(readTools('favorites')).toEqual(['vault']);
    updateTools('favorites', readTools('favorites'), 'vault');
    expect(readTools('favorites')).toEqual([]);
    storage.set('vajrapix.recent', 'invalid');
    expect(readTools('recent')).toEqual([]);
  } finally { vi.unstubAllGlobals(); }
});

it('renders compact text links for the three utility pages', () => {
  const html = renderToStaticMarkup(createElement(UtilityFooter, { page: 'home', rail: false, go: vi.fn() }));
  for (const label of ['Contact', 'Privacy', 'Settings']) {
    expect(html).toContain('href="/' + label.toLowerCase() + '"');
    expect(html).toContain('>' + label + '</a>');
  }
  expect(html).not.toContain('<svg');
  expect(html).toContain('text-xs');
});

it('maps pointer travel to layer detents and clamps overshoot', () => {
  expect([-300,-22,4,45,500].map(y => scrubIndex(2,y,8))).toEqual([0,1,2,4,7]);
  expect(scrubIndex(0,100,1)).toBe(0);
});

it('renders all three inline brand marks in both contact areas', () => {
  const html = renderToStaticMarkup(createElement(ContactView));
  for (const area of html.split('</header>')) {
    for (const brand of ['GitHub','Gmail','X']) expect(area).toContain('data-brand="' + brand + '"');
    expect(area.match(/<svg /g)).toHaveLength(3);
  }
});
