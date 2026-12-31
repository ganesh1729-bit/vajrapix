import assert from 'node:assert/strict';
import { env } from 'node:process';
import { chromium } from 'playwright-core';
import { preview } from 'vite';

const browser = await chromium.launch({channel:env.BROWSER_CHANNEL || (env.OS === 'Windows_NT' ? 'msedge' : undefined)});
try {
  const server = await preview({preview:{host:'127.0.0.1',port:0,open:false}});
  try {
    const origin = new URL(server.resolvedUrls.local[0]).origin;
    const page = await browser.newPage({serviceWorkers:'allow',hasTouch:true,viewport:{width:1440,height:960}});
    const failures = [], media = [], workers = [], startup = [];
    const context = page.context();
    context.on('request', request => {
      const url = new URL(request.url());
      if (!/^https?:$/.test(url.protocol)) return;
      if (url.origin !== origin || request.method() !== 'GET') failures.push(request.url());
      startup.push(url.pathname);
    });
    page.on('pageerror', e => failures.push(e.message));
    page.on('worker', worker => workers.push(worker.url()));
    page.setDefaultTimeout(15000);
    let offlineVideo = false;
    await context.route('**/*', route => {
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
    await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
    await page.evaluate(() => document.fonts.ready);
    assert.deepEqual(workers, []);
    assert.deepEqual(media, []);
    const heavy = /(?:worker\.min|\.worker-|View-|AiDetection-|CanvasViewport-|pdfkit|three-|ort-wasm|onnx|tesseract|c2pa|\.(?:wasm|webm|mp4)$)/i;
    assert.deepEqual(startup.filter(path => heavy.test(path)), []);
    assert.equal(await page.getByText(/Built by|GaneshKagarwal/).count(), 0);
    console.log('Cold start with active SW',startup.filter(path => path.endsWith('.js')));
    const cards = page.locator('.story-photo');
    assert.equal(await cards.count(), 7);
    for (const card of await cards.all()) {
      await card.hover();
      await card.getByText(/After · Show original/).waitFor();
      await page.mouse.move(0, 0);
      await card.getByText(/Before · Preview/).waitFor();
    }
    const first = cards.first();
    for (const action of [() => first.press('Space'), () => first.tap()]) {
      await action();
      await first.getByText(/After · Show original/).waitFor();
      await action();
      await first.getByText(/Before · Preview/).waitFor();
    }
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
      if (i === 0) {
        const inspected = () => page.getByText(/Demo photographer/).first().waitFor({state:'attached'});
        await inspected();
        const trigger = page.locator('header summary', {hasText:'Open image'});
        await trigger.press('Enter');
        await page.keyboard.press('Tab');
        assert(await button('Choose image').evaluate(el => el === document.activeElement));
        await page.keyboard.press('Escape');
        assert(await trigger.evaluate(el => el === document.activeElement && !el.parentElement.open));
        await page.keyboard.press('Enter');
        await button('Choose image').waitFor();
        await page.keyboard.press('Escape');
        await page.waitForFunction(async () => {
          const keys = await (await caches.open('vajrapix-tools')).keys();
          return ['InspectorView-', 'image.worker-'].every(part => keys.some(key => key.url.includes(part)));
        });
        await context.setOffline(true);
        try {
          await home();
          await button('Try with Sample Photo →').first().click();
          await inspected();
          console.log('Offline shell and cached Inspector passed');
        } finally { await context.setOffline(false); }
      }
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
    await page.setViewportSize({width:360,height:800});
    await page.emulateMedia({colorScheme:'dark'});
    await home();
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    assert.deepEqual(failures, []);
    console.log('Zero external requests or page errors');
  } finally { await server.close(); }
} finally { await browser.close(); }
