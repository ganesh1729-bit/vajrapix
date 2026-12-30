import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import { expect, it, vi } from 'vitest';
import { deckWheel, visibleLayers } from '../src/components/common/imageDeck';
import { ViewportFooter } from '../src/components/common/ViewportFooter';

it('F3 leaves scrolling alone while a drawing surface is mounted', () => {
  const cycle = vi.fn();
  let drawing = true;
  const handle = deckWheel(cycle, () => drawing);
  const event = { deltaX: 0, deltaY: 1, ctrlKey: false, metaKey: false, timeStamp: 0, preventDefault: vi.fn() };
  handle(event);
  handle({ ...event, deltaY: 120 });
  expect(cycle).not.toHaveBeenCalled();
  expect(event.preventDefault).not.toHaveBeenCalled();
  drawing = false;
  handle(event);
  expect(cycle).toHaveBeenCalledExactlyOnceWith(1);
});

it('advances once per wheel burst and leaves zoom and horizontal scrolling to the browser', () => {
  const cycle = vi.fn();
  const handle = deckWheel(cycle);
  const preventDefault = vi.fn();
  const wheel = { deltaX: 0, deltaY: 10, ctrlKey: false, metaKey: false, timeStamp: 0, preventDefault };
  for (const timeStamp of [0, 100, 240]) handle({ ...wheel, timeStamp });
  handle({ ...wheel, timeStamp: 500, deltaY: -5 });
  handle({ ...wheel, timeStamp: 800, ctrlKey: true });
  handle({ ...wheel, timeStamp: 900, metaKey: true });
  handle({ ...wheel, timeStamp: 1000, deltaX: 20 });
  expect(cycle.mock.calls).toEqual([[1], [-1]]);
  expect(preventDefault).toHaveBeenCalledTimes(4);
});

it('shows up to four layers in cycling order and hides them without changing the session', () => {
  const images = ['a', 'b', 'c', 'd', 'e'];
  expect(visibleLayers(images, 3, true)).toEqual(['d', 'e', 'a', 'b']);
  expect(visibleLayers(images, 3, false)).toEqual([]);
  expect(visibleLayers(images, 5, true)).toEqual(['a', 'b', 'c', 'd']);
  expect(visibleLayers([], 0, true)).toEqual([]);
});

it('uses the frame width with a 260px footer floor and retains the entire name in its title', () => {
  const name = 'IMG_' + '20260724_'.repeat(20) + 'HDR.jpg';
  const html = renderToStaticMarkup(createElement(ViewportFooter, { name, peekOriginal: false, showSplit: false }));
  expect(html).toContain('min-w-0 flex-1 truncate');
  expect(html).toContain('title="' + name + '"');
  const css = readFileSync('src/index.css', 'utf8');
  expect(css).toMatch(/\.image-deck\s*\{[^}]*width: var\(--frame-width\)/);
  expect(css).toMatch(/\.image-footer\s*\{[^}]*width: max\(260px, var\(--frame-width\)\)[^}]*max-width: 100%/);
});
