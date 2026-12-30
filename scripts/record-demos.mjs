import { chromium } from 'playwright-core';
import { preview } from 'vite';
import { spawnSync } from 'node:child_process';
import { mkdirSync, statSync } from 'node:fs';
import { env } from 'node:process';
import { Buffer } from 'node:buffer';

function encode(id, frames) {
  const output = 'public/demos/' + id + '.webm';
  for (const width of [1080, 900, 720]) {
    const run = spawnSync('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'image2pipe', '-framerate', '10',
      '-i', '-', '-an', '-vf', 'scale=' + width + ':-2', '-c:v', 'libvpx-vp9', '-pix_fmt', 'yuv420p',
      '-threads', '4', '-row-mt', '1', '-speed', '4', '-b:v', '480k', output], {input: Buffer.concat(frames)});
    if (run.status) throw Error(run.stderr.toString());
    if (statSync(output).size < 500000) return;
  }
  throw Error(output + ' exceeds 500 KB');
}

async function record(browser, origin, id, photo) {
  const page = await browser.newPage({viewport:{width:1440,height:900}, serviceWorkers:'block'});
  page.setDefaultTimeout(45000);
  await page.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
  await page.goto(origin + '/' + id);
  if (id === 'vault') await page.getByRole('button',{name:'Lock',exact:true}).click();
  await page.locator('main input[type=file]').first().setInputFiles('public/showcase/' + photo + '.jpg');
  const button = name => page.getByRole('button', { name }).first();
  const frames = [];
  const hold = async (count = 1) => {
    await page.waitForTimeout(55);
    const shot = await page.screenshot({type:'jpeg',quality:92});
    for (let i=0; i<count; i++) frames.push(shot);
  };
  await page.evaluate(() => {
    const dot = document.createElement('div');
    dot.style.cssText = 'position:fixed;z-index:9999;pointer-events:none;border:2px solid white;background:#10b981;box-shadow:0 0 0 2px black;width:18px;height:18px;border-radius:50%;left:-50px';
    document.body.append(dot);
    document.addEventListener('mousemove', e => {
      dot.style.left = e.clientX - 9 + 'px';
      dot.style.top = e.clientY - 9 + 'px';
    });
  });
  const click = async target => {
    await target.hover();
    await hold(5);
    await target.click();
    await page.waitForTimeout(350);
  };
  if (id === 'inspector') {
    await click(page.getByRole('group',{name:'Inspector mode'}).getByText('Graph & Map'));
    const graph = page.getByLabel('Select evidence to inspect');
    await graph.scrollIntoViewIfNeeded();
    await hold(12);
    await click(page.locator('aside').getByLabel('Zoom in').first());
    await hold(10);
    await click(graph.locator('[role=button]').first());
  } else if (id === 'sanitizer') {
    await click(button(/^Redact Pixels/));
    const surface = page.getByLabel('Redaction viewport');
    await surface.waitFor();
    const box = await surface.boundingBox();
    const move = i => page.mouse.move(box.x+box.width*(.4+i*.01),box.y+box.height*(.625+i*.003));
    await move(0);
    await hold(6);
    await page.mouse.down();
    for (let i=1;i<=18;i++) { await move(i); await hold(); }
    await page.mouse.up();
    await hold(6);
    await button(/^Apply Irreversible/).hover();
  } else if (id === 'forensics') {
    await click(button(/^ELA/));
    await page.getByLabel('Magnifier Loupe').selectOption('4');
    const box = await page.getByLabel(/Click to lock or unlock/).boundingBox();
    for (let i=0;i<21;i++) {
      await page.mouse.move(box.x+box.width*(.35+i*.015),box.y+box.height*.46);
      await hold();
    }
    await page.getByLabel('Magnifier Loupe').selectOption('0');
    await click(button(/^Luminance Gradient/));
  } else {
    const input = page.locator('input[type=password]').first();
    await click(input);
    for (const key of 'Demo only 2026!') { await input.pressSequentially(key); await hold(); }
    await click(button(/^Lock image$/));
    await page.getByText(/SEALED/).first().scrollIntoViewIfNeeded();
  }
  await hold(55-frames.length);
  await page.close();
  encode(id, frames);
}

if (spawnSync('ffmpeg',['-version']).status !== 0) throw Error('Install FFmpeg on PATH to record videos.');
mkdirSync('public/demos',{recursive:true});
const browser = await chromium.launch({channel:env.BROWSER_CHANNEL || (env.OS === 'Windows_NT' ? 'msedge' : undefined)});
try {
  // Same built app and configuration as npm run preview, with an ephemeral port.
  const server = await preview({preview:{host:'127.0.0.1',port:0,open:false}});
  try {
    const origin = new URL(server.resolvedUrls.local[0]).origin;
    for (const [id,photo] of Object.entries({inspector:'01-inspector',sanitizer:'02-sanitizer',forensics:'03-forensics',vault:'06-vault'})) {
      console.log('Recording', id);
      await record(browser, origin, id, photo);
    }
  } finally { await server.close(); }
} finally { await browser.close(); }
