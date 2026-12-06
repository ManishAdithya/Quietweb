import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { resolve } from 'node:path';

const ui = resolve(import.meta.dirname, 'src/ui');

// Extension UI pages. Background and content scripts are bundled separately by esbuild (scripts/build.mjs).
export default defineConfig({
  root: ui,
  base: './',
  publicDir: resolve(import.meta.dirname, 'public'),
  plugins: [react(), tailwindcss()],
  build: {
    outDir: resolve(import.meta.dirname, 'dist'),
    emptyOutDir: false,
    target: 'chrome121',
    modulePreload: { polyfill: false },
    chunkSizeWarningLimit: 1500,
    // never inline fonts as data: URLs; the extension CSP only allows font-src 'self'
    assetsInlineLimit: (file) => (/\.(woff2?|ttf|otf)$/.test(file) ? false : undefined),
    rollupOptions: {
      input: {
        popup: resolve(ui, 'popup.html'),
        sidepanel: resolve(ui, 'sidepanel.html'),
        dashboard: resolve(ui, 'dashboard.html'),
      },
    },
  },
});
