import { defineConfig } from 'vite';
import { resolve } from 'node:path';

// QuietWeb marketing / landing website (static, local-first, no analytics).
export default defineConfig({
  root: import.meta.dirname,
  base: './',
  publicDir: false,
  build: {
    outDir: resolve(import.meta.dirname, '../dist-site'),
    emptyOutDir: true,
    target: 'es2022',
    chunkSizeWarningLimit: 900,
  },
  server: { port: 5180 },
  preview: { port: 5181 },
});
