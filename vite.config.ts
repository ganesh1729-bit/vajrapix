import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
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
        icons: [{ src: '/favicon.svg', sizes: 'any', type: 'image/svg+xml' }],
        file_handlers: [{
          action: '/',
          accept: { 'application/x-vajrapix-vault': ['.vj'] },
        }],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,wasm,woff,woff2,webmanifest}'],
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
      },
    }),
  ],
  worker: {
    format: 'es',
  },
  build: {
    target: 'es2022',
  },
});
