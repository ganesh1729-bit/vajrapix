import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';
import { headers } from './vercel.json';
import type { PreviewServer, ViteDevServer } from 'vite';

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
        globIgnores: ['**/ort-wasm-*.wasm', '**/tesseract-core*.js', '**/tesseract-core*.wasm'],
        runtimeCaching: [{
          urlPattern: /\/assets\/(?:ort-wasm-[\w.-]+\.wasm|tesseract-core-[\w.-]+\.js)$/,
          handler: 'CacheFirst',
          options: { cacheName: 'vajrapix-ai-runtimes', expiration: { maxEntries: 4 } },
        }],
        globPatterns: ['**/*.{js,css,html,svg,png,wasm,woff,woff2,webmanifest}'],
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
      },
    }),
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
