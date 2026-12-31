// Exercise the real Comlink worker and browser codecs with bundled and generated fixtures.
import type * as WorkerModule from '../src/workers/workerClient';
import type * as PhotoTagsModule from '../src/utils/photoTags';
import type * as PresetModule from '../src/core/sanitizer/presets';
import { checkInteractions } from './browserInteractions.ts';
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';
import type { ForensicParams } from '../src/types/forensics';

const server = await createServer({
  // Vite 6 injects its development socket even with HMR off. Keep the app's
  // connect-src 'none' policy and exercise it without that dev-only connection.
  // Warm worker dependencies up front so Vite cannot reload mid-interaction.
  optimizeDeps: { include: ['fast-png', 'fflate', 'exifr', '@huggingface/transformers', 'idb-keyval', 'tesseract.js'] },
  plugins: [{
    name: 'offline-browser-tests',
    transform(code, id) {
      if (id.endsWith('/vite/dist/client/client.mjs')) {
        return code.replace('transport.connect(createHMRHandler(handleMessage));', '');
      }
    },
  }],
  server: { host: '127.0.0.1', port: 5194, hmr: false, strictPort: true },
});
try {
  await server.listen();
  const origin = 'http://127.0.0.1:5194';
  const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'msedge' });
  try {
    const page = await browser.newPage();
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', msg => {
      if (msg.type() === 'error') errors.push(msg.text());
    });
    await page.route('**/*', route => {
      const request = route.request();
      if (new URL(request.url()).origin !== origin || request.method() !== 'GET') {
        errors.push(request.method() + ' ' + request.url());
        return route.abort();
      }
      return route.continue();
    });
    await page.goto(origin);
    await page.getByRole('button', { name: /choose image/i }).waitFor();
    const results = await page.evaluate(async () => {
      const local = (path: string) => import('/src/' + path + '.ts');
      const { imageEngine: engine }: typeof WorkerModule =
        await local('workers/workerClient');
      const { injectTextChunks }: typeof PhotoTagsModule =
        await local('utils/photoTags');
      const { SANITIZE_PRESETS }: typeof PresetModule =
        await local('core/sanitizer/presets');
      const photo = new Image();
      photo.src = '/showcase/01-inspector.webp';
      await photo.decode();
      const canvas = document.createElement('canvas');
      canvas.width = 900;
      canvas.height = 600;
      canvas.getContext('2d')!.drawImage(photo, 0, 0, 900, 600);
      const blob = await new Promise<Blob>(resolve => canvas.toBlob(value => resolve(value!)));
      const sample = { name: 'avenue.png', buffer: injectTextChunks(new Uint8Array(await blob.arrayBuffer()),
        ['Author','GPS','Software','Comment','Camera'].map(key => [key, 'demo'])) };
      const source = await engine.decodeImageToPixels(sample.buffer);
      const report = await engine.inspectImage(sample.buffer, sample.name);
      if (!report.stats || report.stats.width !== source.width || report.sha256.length !== 64) {
        throw Error('Missing image statistics or digest');
      }
      const checks: string[] = [];
      for (const { options, id } of SANITIZE_PRESETS) {
        const { proof, result } = await engine.sanitizeImage(sample.buffer, options);
        if (!proof.isVerifiedClean || proof.remainingTagCount || proof.originalTagCount < 5 ||
            result.mimeType !== options.format) throw Error(id + ' ' + JSON.stringify(proof));
        checks.push(id);
      }
      const { result } = await engine.sanitizeImage(sample.buffer, {
        format: 'image/jpeg', quality: 0.83, resize: { maxWidth: 300 },
      });
      const jpeg = await engine.inspectImage(result.buffer, 'IMG_20260724_103320367_HDR.jpg');
      if (jpeg.stats?.width !== 300 || jpeg.stats.height !== 200 ||
          !jpeg.evidence.jpeg?.tables.length || !jpeg.evidence.jpeg.frame) throw Error('JPEG analysis');
      checks.push('JPEG structure + custom resize');

      const modes: ForensicParams[] = [
        { mode: 'bitplane', bit: 0, channel: 'rgb' },
        { mode: 'levels', blackPoint: 250, whitePoint: 255, gamma: 1 },
        { mode: 'clahe', clipLimit: 35, tileGridSize: 8 },
        { mode: 'channel', channel: 'r' },
        { mode: 'fft', boost: 1.4, channel: 'luminance' },
        { mode: 'ela', quality: 0.9, gain: 12 },
      ];
      for (const params of modes) {
        const { pixels } = await engine.runForensics(source, params);
        if (!pixels.data.some((v, i) => v !== source.data[i])) throw Error(params.mode);
        checks.push(params.mode);
      }
      const message = 'Vajrapix 🖼 नमस्ते';
      for (const depth of [1, 2] as const) {
        const white = { width: 128, height: 128, data: new Uint8ClampedArray(128 * 128 * 4).fill(255) };
        white.data[3] = 17;
        const passphrase = depth === 2 ? '  demo  ' : undefined;
        const { pixels } = await engine.encodeLsbWatermark(white, { message, bitsPerChannel: depth, passphrase });
        const encoded = await engine.encodePixelsToImage(pixels, 'image/png');
        const decoded = await engine.decodeImageToPixels(encoded);
        if (!decoded.data.every((v, i) => v === pixels.data[i])) throw Error('PNG changed pixels');
        const secret = await engine.decodeLsbWatermark(decoded, passphrase);
        if (secret.message !== message || secret.bitsPerChannel !== depth) throw Error('LSB round trip');
        checks.push(depth + '-bit PNG');
      }
      return checks;
    });
    await checkInteractions(page);
    assert.deepEqual(errors, []);
    console.log('Browser checks passed:', results.join(', '));
  } finally {
    await browser.close();
  }
} finally {
  await server.close();
}
