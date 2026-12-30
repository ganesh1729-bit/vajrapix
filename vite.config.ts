import { readdir, readFile, stat } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';
import { headers } from './vercel.json';
import type { Plugin, PreviewServer, ViteDevServer } from 'vite';

const assetSizeLimit = 25 * 1024 * 1024;
const ortWasmAsset = /(?:^|\/)ort-wasm-[\w.-]+\.wasm$/;

function omitOrtWasm(): Plugin {
  return {
    name: 'omit-cdn-ort-wasm',
    apply: 'build',
    generateBundle: {
      order: 'post',
      handler(_options, bundle) {
        // Transformers.js supplies its own version-matched jsDelivr URLs.
        for (const [name, entry] of Object.entries(bundle)) {
          if (entry.type === 'asset' && ortWasmAsset.test(name)) delete bundle[name];
        }
      },
    },
  };
}

function verifyCloudflareAssets(): Plugin {
  let outDir: string;
  let verify: boolean;
  return {
    name: 'verify-cloudflare-assets',
    apply: 'build',
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir);
      verify = config.build.write;
    },
    // Run after Workbox writes the service worker and Vite copies public assets.
    closeBundle: {
      order: 'post',
      sequential: true,
      async handler() {
        if (!verify) return;
        for (const entry of await readdir(outDir, { recursive: true, withFileTypes: true })) {
          if (entry.isDirectory()) continue;
          const path = join(entry.parentPath, entry.name);
          if ((await stat(path)).size >= assetSizeLimit) {
            this.error(`${path} must be smaller than 25 MiB for Cloudflare Workers.`);
          }
        }
        const serviceWorker = await readFile(join(outDir, 'sw.js'), 'utf8');
        if (/\burl\s*:\s*['"][^'"]*(?:(?:ort-wasm|onnx|tesseract|c2pa)[^'"]*|\.(?:mp4|webm))['"]/i.test(serviceWorker)) {
          this.error('sw.js must exclude inference runtimes and videos from its precache.');
        }
      },
    },
  };
}

function workerHeaders(server: ViteDevServer | PreviewServer) {
  server.middlewares.use((req, res, next) => {
    if (/^\/(?:src\/workers\/ai\.worker\.ts|assets\/ai\.worker-[\w-]+\.js)(?:\?|$)/.test(req.url ?? '')) {
      for (const { key, value } of headers[0]!.headers) res.setHeader(key, value);
    }
    next();
  });
}

// The plugin's inline file handler type only declares action and accept.
const vaultFileHandler = {
  action: '/',
  accept: { 'application/x-vajrapix-vault': ['.vj'] },
  icons: [{ src: '/vj-file-256x256.png', sizes: '256x256', type: 'image/png' }],
};

export default defineConfig({
  plugins: [
    { name: 'ai-worker-csp', configureServer: workerHeaders, configurePreviewServer: workerHeaders },
    omitOrtWasm(),
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      manifest: {
        name: 'vajrapix',
        short_name: 'vajrapix',
        theme_color: '#F3F1EA',
        background_color: '#F3F1EA',
        display: 'standalone',
        start_url: '/',
        scope: '/',
        icons: [
          { src: '/favicon.svg', sizes: 'any', type: 'image/svg+xml' },
          { src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: '/pwa-512x512.png', sizes: '512x512', type: 'image/png' },
        ],
        file_handlers: [vaultFileHandler],
      },
      workbox: {
        navigateFallback: '/index.html',
        // Only cache large inference runtimes when the corresponding engine is used.
        globIgnores: ['**/*ort-wasm*', '**/*onnx*', '**/*tesseract*', '**/*c2pa*', '**/*.{webm,mp4}', 'showcase/*.{jpg,png}'],
        runtimeCaching: [{
          urlPattern: /\/assets\/(?:tesseract-core-[\w.-]+\.js|c2pa[\w.-]+\.(?:wasm|js))$/,
          handler: 'CacheFirst',
          options: { cacheName: 'vajrapix-ai-runtimes', expiration: { maxEntries: 4 } },
        }],
        globPatterns: ['**/*.{js,css,html,svg,png,webp,wasm,woff,woff2,webmanifest}'],
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
      },
    }),
    verifyCloudflareAssets(),
  ],
  worker: {
    format: 'es',
  },
  build: {
    // Keep small bundled fonts on the same origin under the strict CSP.
    assetsInlineLimit: 0,
    target: 'es2022',
  },
});
