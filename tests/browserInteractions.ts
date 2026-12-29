import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';

async function sendPng(page: Page, action: 'drop' | 'paste') {
  await page.evaluate(async kind => {
    const canvas = document.createElement('canvas');
    canvas.width = 800;
    canvas.height = 400;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = 'white';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = 'rgb(254 254 254)';
    ctx.fillRect(0, 0, 400, 400);
    const png = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve));
    if (!png) throw Error('Unable to create PNG fixture');
    const data = new DataTransfer();
    data.items.add(new File([png], 'dropped.png', { type: 'image/png' }));
    if (kind === 'paste') {
      document.body.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, clipboardData: data }));
    } else {
      for (const event of ['dragenter', 'dragover', 'drop']) {
        document.body.dispatchEvent(new DragEvent(event, { bubbles: true, dataTransfer: data }));
      }
    }
  }, action);
  const name = action === 'paste' ? 'pasted_screenshot.png' : 'dropped.png';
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
    await page.locator('nav [aria-current="page"]').filter({ hasText: tab }).waitFor();
  };
  assert.equal(await page.title(), 'vajrapix');
  await select('5', 'Convert');
  await select('2', 'Sanitizer');
  await select('4', 'Watermark');
  await select('1', 'Inspector');
  await page.setViewportSize({ width: 360, height: 800 });
  await checkWidth(page);
  await sendPng(page, 'drop');
  await checkWidth(page);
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
  await page.locator('[aria-label^="Image preview."]').focus();
  await page.keyboard.down('Space');
  try {
    await page.getByText('Original (Peek)', { exact: true }).waitFor();
    assert.equal(await overlay.count(), 0);
  } finally {
    await page.keyboard.up('Space');
  }
  await overlay.waitFor();
  await select('1', 'Inspector');
  await overlay.waitFor({ state: 'detached' });
  await sendPng(page, 'paste');
  assert.equal(await page.getByAltText('dropped.png', { exact: true }).count(), 0);
  await page.getByRole('button', { name: /^Clear( active image)?$/i }).click();
  await page.getByRole('button', { name: /choose image/i }).waitFor();
  assert.equal(await page.getByAltText('pasted_screenshot.png', { exact: true }).count(), 0);
}
