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

// Follow only static imports of the entry and the lazy homepage. Worker builds
// and other dynamic imports must first be requested by the user.
const shellScripts = new Set<string>();
function collectShellScripts(): Plugin {
  return {
    name: 'collect-shell-scripts',
    apply: 'build',
    generateBundle(_, bundle) {
      shellScripts.clear();
      function visit(name: string) {
        const chunk = bundle[name];
        if (chunk?.type !== 'chunk' || shellScripts.has(name)) return;
        shellScripts.add(name);
        chunk.imports.forEach(visit);
      }
      for (const chunk of Object.values(bundle)) {
        if (chunk.type === 'chunk' && (chunk.isEntry || chunk.facadeModuleId?.endsWith('/features/home/Home.tsx'))) {
          visit(chunk.fileName);
        }
      }
    },
  };
}

function splitOrtWasm(): Plugin {
  return {
    name: 'split-local-ort-wasm',
    apply: 'build',
    generateBundle: {
      order: 'post',
      handler(_options, bundle) {
        // Keep the local WebGPU runtime under the per-asset Cloudflare limit.
        for (const [name, entry] of Object.entries(bundle)) {
          if (entry.type !== 'asset' || !ortWasmAsset.test(name) || entry.source.length < assetSizeLimit) continue;
          if (!name.includes('.asyncify-')) {
            delete bundle[name];
            continue;
          }
          for (const [i, chunk] of [entry.source.slice(0, 16 << 20), entry.source.slice(16 << 20)].entries()) {
            this.emitFile({ type: 'asset', fileName: name.replace('.asyncify-', '.part' + i + '-'), source: chunk });
          }
          delete bundle[name];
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
        if (/\burl\s*:\s*['"][^'"]*(?:(?:locale-|worker\.min|\.worker-|pdfkit|three-|ort-wasm|onnx|tesseract|c2pa|View-)[^'"]*|\.(?:wasm|mp4|webm))['"]/i.test(serviceWorker)) {
          this.error('sw.js must exclude on-demand tools, workers and videos from its precache.');
        }
      },
    },
  };
}

function workerHeaders(server: ViteDevServer | PreviewServer) {
  server.middlewares.use((req, res, next) => {
    const path = req.url?.split('?')[0];
    for (const rule of headers) {
      const prefix = rule.source.split(':')[0]!;
      const source = '/src/workers/' + prefix.slice('/assets/'.length, -1) + '.ts';
      if (path === source || (path?.startsWith(prefix) && path.endsWith('.js'))) {
        for (const { key, value } of rule.headers) res.setHeader(key, value);
      }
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

export default defineConfig(({ mode }) => ({
  plugins: [
    // Only the separate Tauri bundle can talk to the in-process binary IPC handler.
    // Android needs this channel for large replies even when requests use postMessage.
    mode === 'native' && {
      name: 'tauri-local-ipc',
      transformIndexHtml(html) {
        return html.replace("connect-src 'none';", 'connect-src ipc://localhost http://ipc.localhost;')
          .replace('initial-scale=1.0', 'initial-scale=1.0, viewport-fit=cover');
      },
    },
    { name: 'ai-worker-csp', configureServer: workerHeaders, configurePreviewServer: workerHeaders },
    splitOrtWasm(),
    react(),
    tailwindcss(),
    collectShellScripts(),
    VitePWA({
      disable: mode === 'native',
      registerType: 'autoUpdate',
      integration: {
        beforeBuildServiceWorker({ workbox }) {
          workbox.globPatterns?.push(...shellScripts);
        },
      },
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
        skipWaiting: true,
        clientsClaim: true,
        cleanupOutdatedCaches: true,
        // Each controller serves its own revision of the offline shell.
        navigateFallback: '/index.html',
        globPatterns: ['index.html', 'assets/workbox-window*.js', 'manifest.webmanifest', '*.svg', 'pwa-*.png',
          'vj-file-*.png', 'showcase/*.webp', 'assets/*.css', 'assets/*-latin-*.woff2'],
        globIgnores: ['**/locale-*.js', '**/*.{mp4,webm}', '**/worker.min*.js', '**/*.worker-*.js', '**/*{ort-wasm,onnx,tesseract,c2pa,pdfkit,three-}*'],
        runtimeCaching: [{
          urlPattern: ({ sameOrigin, url }) => sameOrigin && /^\/assets\/[\w.-]+-[\w-]{8}\.(js|mjs|wasm)$/.test(url.pathname),
          handler: 'CacheFirst',
          options: { cacheName: 'vajrapix-tools', expiration: { maxEntries: 128 } },
        }],
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
      },
    }),
    mode !== 'native' && verifyCloudflareAssets(),
  ],
  worker: {
    format: 'es',
  },
  build: {
    outDir: mode === 'native' ? 'dist-native' : 'dist',
    // Keep small bundled fonts on the same origin under the strict CSP.
    assetsInlineLimit: 0,
    target: 'es2022',
  },
  clearScreen: false,
  server: {
    // React Refresh injects an inline preamble and requires a socket, both blocked by CSP.
    hmr: false,
    port: 5173,
    strictPort: true,
    watch: {
      ignored: ["**/src-tauri/**"],
    },
  },
}));
