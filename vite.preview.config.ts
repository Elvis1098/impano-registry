import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
/** One self-contained page, for showing the product without a server. */
export default defineConfig({
  root: 'preview',
  base: './',
  publicDir: '../public',
  plugins: [react()],
  build: {
    outDir: '../dist-preview',
    emptyOutDir: true,
    target: 'es2022',
    assetsInlineLimit: (f) => (f.endsWith('.wasm') ? true : f.includes('fontsource') ? false : undefined),
    chunkSizeWarningLimit: 2000,
  },
});
