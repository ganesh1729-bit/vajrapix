import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';

async function sendPng(page: Page, action: 'drop' | 'paste', portrait = false) {
  const filename = portrait ? 'IMG_' + '20260724_103320_'.repeat(10) + 'HDR.png' : 'dropped.png';
  await page.evaluate(async ({ kind, portrait, filename }) => {
    const canvas = document.createElement('canvas');
    canvas.width = portrait ? 120 : 800;
    canvas.height = 400;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = 'white';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = 'rgb(254 254 254)';
    ctx.fillRect(0, 0, 400, 400);
    if (portrait) ctx.clearRect(0, 0, 100, 200);
    const png = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve));
    if (!png) throw Error('Unable to create PNG fixture');
    const data = new DataTransfer();
    data.items.add(new File([png], filename, { type: 'image/png' }));
    if (kind === 'paste') {
      document.body.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, clipboardData: data }));
    } else {
      for (const event of ['dragenter', 'dragover', 'drop']) {
        document.body.dispatchEvent(new DragEvent(event, { bubbles: true, dataTransfer: data }));
      }
    }
  }, { kind: action, portrait, filename });
  const name = action === 'paste' ? 'pasted_screenshot.png' : filename;
  await page.getByAltText(name, { exact: true }).waitFor();
  await page.locator('aside .terminal').first().waitFor();
}

async function checkWidth(page: Page) {
  const overflow = await page.evaluate(() =>
    document.documentElement.scrollWidth - document.documentElement.clientWidth);
  assert.equal(overflow, 0, 'Workspace overflows the mobile viewport');
}

export async function checkInteractions(page: Page): Promise<void> {
  const desktop = page.viewportSize() ?? { width: 1366, height: 768 };
  const select = async (key: string, tab: string) => {
    await page.keyboard.press(key);
    await page.locator('header h1').filter({ hasText: tab }).waitFor();
  };
  assert.equal(await page.title(), 'Vajrapix — Inspect, verify, and lock any photo locally');
  await select('5', 'Convert');
  await select('2', 'Sanitizer');
  await select('4', 'Watermark');
  await select('1', 'Inspector');
  await page.setViewportSize({ width: 360, height: 800 });
  await checkWidth(page);
  await sendPng(page, 'drop', true);
  for (const width of [360, 390, 430]) {
    await page.setViewportSize({ width, height: 800 });
    await checkWidth(page);
    const stage = page.locator('.photo-stage');
    const size = await stage.boundingBox();
    assert(size && Math.abs(size.width / size.height - 0.3) < 0.01);
    assert(size.width < width / 2);
    const footer = await page.locator('.image-footer').boundingBox();
    assert(footer && Math.abs(footer.width - Math.max(260, size.width)) < 1);
    assert(Math.abs(footer.x + footer.width / 2 - size.x - size.width / 2) < 1);
    assert(await page.locator('span[title^="IMG_"]').first().evaluate(el =>
      el.clientWidth < el.scrollWidth && getComputedStyle(el).textOverflow === 'ellipsis' &&
      el.getBoundingClientRect().right <= window.innerWidth));
  }
  await page.setViewportSize({ width: 360, height: 800 });
  await page.getByRole('button', { name: 'Zoom out' }).click();
  await page.getByRole('button', { name: 'Fit', exact: true }).click();
  await checkWidth(page);
  await page.getByRole('button', { name: 'Summarize in Plain English' }).click();
  await page.getByText('Hide summary').waitFor();
  assert.equal(await page.getByRole('group', { name: 'Canvas stage backdrop' }).count(), 0);
  await select('6', 'Vault');
  await page.getByLabel('Show password').click();
  await page.getByLabel('Hide password').click();
  await checkWidth(page);
  await select('1', 'Inspector');
  await page.getByRole('button', { name: 'Clear images', exact: true }).click();
  await sendPng(page, 'drop');
  await select('2', 'Sanitizer');
  const handle = page.locator('.split-handle');
  await handle.waitFor();
  const split = page.getByRole('button', { name: 'Split', exact: true });
  assert.equal(await split.getAttribute('aria-pressed'), 'false');
  const frame = page.locator('.photo-stage');
  await frame.scrollIntoViewIfNeeded();
  const bounds = await frame.boundingBox();
  assert(bounds && Math.abs(bounds.width / bounds.height - 2) < 0.01);
  const drag = async (from: number, to: number) => {
    const rect = await frame.boundingBox();
    assert(rect);
    await page.mouse.move(rect.x + from * rect.width, rect.y + rect.height * 0.45);
    await page.mouse.down();
    await page.mouse.move(rect.x + to * rect.width, rect.y + rect.height * 0.7, { steps: 6 });
    await page.mouse.up();
  };
  await drag(0.95, 0.3);
  assert.equal(await split.getAttribute('aria-pressed'), 'true');
  await split.click();
  const session = await page.context().newCDPSession(page);
  async function swipe(start: number, end: number) {
    await frame.scrollIntoViewIfNeeded();
    const box = await frame.boundingBox();
    assert(box);
    for (const type of ['touchStart', 'touchMove', 'touchEnd'] as const) {
      const first = type === 'touchStart';
      await session.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{
        x: box.x + box.width * (first ? start : end), y: box.y + box.height * (first ? 0.4 : 0.7),
      }] });
    }
  }
  const hold = page.getByRole('button', { name: 'Hold Space peek' });
  await hold.scrollIntoViewIfNeeded();
  const pill = await hold.boundingBox();
  assert(pill);
  await session.send('Input.dispatchTouchEvent', { type: 'touchStart',
    touchPoints: [{ x: pill.x + pill.width / 2, y: pill.y + pill.height / 2 }] });
  await page.getByText('Original (Peek)', { exact: true }).waitFor();
  await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await handle.waitFor();
  await swipe(0.95, 0.25);
  assert.equal(await split.getAttribute('aria-pressed'), 'true');
  await split.click();
  await page.getByText('Redact Pixels', { exact: true }).first().click();
  await frame.locator('svg[aria-label="Redaction viewport"]').waitFor();
  await frame.scrollIntoViewIfNeeded();
  await drag(0.2, 0.6);
  const mask = frame.locator('rect');
  assert(Math.abs(Number(await mask.getAttribute('width')) - 320) < 3);
  await page.getByRole('button', { name: 'Undo' }).click();
  assert.equal(await mask.count(), 0);
  await swipe(0.1, 0.7);
  await mask.waitFor();
  await page.getByRole('button', { name: 'Apply Irreversible Redaction' }).click();
  await page.getByText(/BAKED/).waitFor();
  await select('3', 'Forensics');
  await page.getByRole('button', { name: 'Distance Estimator' }).click();
  await frame.locator('svg[aria-label="Measure vertical span"]').waitFor();
  await swipe(0.4, 0.5);
  await frame.locator('line').waitFor({ state: 'attached' });
  assert.equal(await page.getByLabel('Pixel height').inputValue(), '120');
  await session.detach();
  await checkWidth(page);
  await select('1', 'Inspector');
  await page.getByRole('button', { name: 'Clear images', exact: true }).click();
  await sendPng(page, 'drop');
  await page.setViewportSize(desktop);
  const stage = page.locator('.photo-stage');
  await Promise.all([page.waitForEvent('filechooser'), stage.click()]);
  await select('5', 'Convert');
  await page.getByRole('button', { name: 'ICO', exact: true }).click();
  await page.getByText(/OUTPUT.*converted\.ico/).waitFor();
  const [icon] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download converted image' }).click(),
  ]);
  assert.equal(icon.suggestedFilename(), 'dropped_converted.ico');
  await select('3', 'Forensics');
  await page.getByRole('button', { name: /Corporate App Watermark/i }).click();
  const overlay = page.getByAltText('BITPLANE', { exact: true });
  await overlay.waitFor();
  await split.click();
  await split.focus();
  const range = page.getByLabel('Percentage of processed output');
  const position = await range.inputValue();
  await page.keyboard.down('Space');
  try {
    await page.getByText('Original (Peek)', { exact: true }).waitFor();
    assert.equal(await overlay.count(), 0);
  } finally {
    await page.keyboard.up('Space');
  }
  await overlay.waitFor();
  assert.equal(await split.getAttribute('aria-pressed'), 'true');
  assert.equal(await range.inputValue(), position);
  const peek = page.getByRole('button', { name: 'Hold Space peek' });
  await peek.hover();
  await page.mouse.down();
  await page.getByText('Original (Peek)', { exact: true }).waitFor();
  await page.mouse.up();
  await overlay.waitFor();
  await select('1', 'Inspector');
  await overlay.waitFor({ state: 'detached' });
  await sendPng(page, 'paste');
  assert.equal(await page.getByAltText('dropped.png', { exact: true }).count(), 0);
  const tray = page.getByRole('group', { name: 'Image layers' });
  await tray.getByText('1 / 2').waitFor();
  for (const viewport of [{ width: 360, height: 800 }, desktop]) {
    await page.setViewportSize(viewport);
    const wheel = page.locator('.jog-wheel');
    await wheel.waitFor();
    const photoBox = await page.locator('.image-deck').boundingBox();
    const wheelBox = await wheel.boundingBox();
    assert(photoBox && wheelBox);
    assert(viewport.width === 360 ? wheelBox.y >= photoBox.y + photoBox.height
      : wheelBox.x >= photoBox.x + photoBox.width);
  }
  await tray.getByText('Hide layers').click();
  assert.equal(await page.locator('.deck-layer').count(), 0);
  await tray.getByText('Show layers (2)').click();
  await stage.hover();
  await page.mouse.wheel(0, 100);
  await tray.getByText('2 / 2').waitFor();
  await page.getByAltText('dropped.png', { exact: true }).waitFor();
  await tray.getByLabel('Previous image').click();
  await tray.getByText('1 / 2').waitFor();
  const edge = await page.locator('.image-deck').boundingBox();
  assert(edge);
  await page.mouse.click(edge.x + edge.width / 2, edge.y + edge.height + 5);
  await tray.getByText('2 / 2').waitFor();
  await tray.getByLabel('Remove current image').click();
  assert.equal(await tray.count(), 0);
  await page.getByAltText('pasted_screenshot.png', { exact: true }).waitFor();
  await page.getByRole('button', { name: 'Clear images' }).click();
  await page.getByRole('button', { name: /choose image/i }).waitFor();
  assert.equal(await page.getByAltText('pasted_screenshot.png', { exact: true }).count(), 0);
}
