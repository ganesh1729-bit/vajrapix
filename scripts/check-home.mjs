import assert from 'node:assert/strict';
import { env } from 'node:process';
import { chromium } from 'playwright-core';
import { preview } from 'vite';

const browser = await chromium.launch({channel:env.BROWSER_CHANNEL || (env.OS === 'Windows_NT' ? 'msedge' : undefined)});
try {
  const server = await preview({preview:{host:'127.0.0.1',port:0,open:false}});
  try {
    const origin = new URL(server.resolvedUrls.local[0]).origin;
    const page = await browser.newPage({serviceWorkers:'block',viewport:{width:1440,height:960}});
    const failures = [], media = [], workers = [];
    page.on('pageerror', e => failures.push(e.message));
    page.on('worker', worker => workers.push(worker.url()));
    page.setDefaultTimeout(15000);
    let offlineVideo = false;
    await page.route('**/*', route => {
      const request = route.request();
      const url = new URL(request.url());
      if (url.origin !== origin || request.method() !== 'GET') {
        failures.push(request.url());
        return route.abort();
      }
      if (url.pathname.endsWith('.webm')) {
        media.push(url.pathname);
        if (offlineVideo) return route.abort();
      }
      return route.continue();
    });
    const button = name => page.getByRole('button',{name,exact:true});
    const home = async () => {
      await page.goto(origin);
      await button('Play demo').waitFor();
    };
    await home();
    await page.evaluate(() => document.fonts.ready);
    assert.deepEqual(workers, []);
    assert.deepEqual(media, []);
    await button('Play demo').click();
    await page.waitForFunction(() => document.querySelector('video')?.currentTime > 0);
    await button('Pause demo').click();
    offlineVideo = true;
    await page.getByRole('button',{name:/Plate redaction/}).click();
    await button('Play demo').click();
    await page.getByText(/animated preview/).waitFor();
    for (const [i,path] of ['inspector','sanitizer','forensics','inspector/ai','watermark','convert','vault'].entries()) {
      await home();
      await button('Try with Sample Photo →').nth(i).click();
      await page.waitForURL(origin+'/'+path);
      await page.locator('main aside').waitFor();
      if (i === 0) await page.getByText(/Demo photographer/).first().waitFor({state:'attached'});
      if (i === 2 || i === 3) {
        await button('? Visual Guide').click();
        const dialog = page.getByRole('dialog');
        await dialog.getByRole('img',{name:i===2?'ELA illustration':'AI illustration'}).waitFor();
        await dialog.getByText('JPEG',{exact:true}).click();
        await dialog.getByRole('img',{name:'JPEG illustration'}).waitFor();
        await page.keyboard.press('Escape');
        await dialog.waitFor({state:'hidden'});
        if (i === 2) await page.getByText(/repeated textured pair/).first().waitFor();
      }
      console.log('Checked',path);
    }
    await page.setViewportSize({width:375,height:800});
    await page.emulateMedia({colorScheme:'dark'});
    await home();
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    assert.deepEqual(failures, []);
  } finally { await server.close(); }
} finally { await browser.close(); }
