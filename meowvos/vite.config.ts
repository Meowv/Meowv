import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath, URL } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import vue from '@vitejs/plugin-vue';
import { defineConfig } from 'vitest/config';
import { wallpaperCatalog } from './vite-wallpaper.ts';

export default defineConfig({
  worker: { format: 'es' },
  plugins: [
    vue(),
    tailwindcss(),
    wallpaperCatalog(),
    {
      name: 'preview-decoder-notices',
      apply: 'build',
      generateBundle() {
        for (const path of [
          'libheif-js/libheif-wasm',
          'tiff',
          'cfb',
          'sql.js',
          '@lingo-reader/mobi-parser',
        ]) {
          this.emitFile({
            type: 'asset',
            fileName:
              'assets/licenses/' +
              (path.startsWith('@') ? path.split('/')[1] : path.split('/')[0]) +
              '.txt',
            source: readFileSync(new URL('./node_modules/' + path + '/LICENSE', import.meta.url)),
          });
        }
      },
    },
    {
      name: 'pdf-local-assets',
      apply: 'build',
      generateBundle() {
        for (const folder of ['cmaps', 'standard_fonts', 'wasm']) {
          const dir = new URL('./node_modules/pdfjs-dist/' + folder + '/', import.meta.url);
          for (const name of readdirSync(dir)) {
            if (name.startsWith('quickjs-') || name.endsWith('.wasm')) continue;
            this.emitFile({
              type: 'asset',
              fileName: 'assets/pdf/' + folder + '/' + name,
              source: readFileSync(new URL(name, dir)),
            });
          }
        }
      },
    },
  ],
  optimizeDeps: {
    include: [
      '@microsoft/signalr',
      'markdown-it',
      'mermaid',
      'd3',
      'highlight.js/lib/common',
      'hls.js',
      'pdfjs-dist',
      'pdfjs-dist/web/pdf_viewer.mjs',
    ],
  },
  resolve: {
    alias: [
      {
        find: '@',
        replacement: fileURLToPath(new URL('./src', import.meta.url)),
      },
    ],
  },
  server: {
    host: '0.0.0.0',
    port: 4000,
    strictPort: true,
    proxy: {
      '/api': {
        target: 'http://localhost:5000',
        changeOrigin: false,
        ws: true,
      },
    },
  },
  preview: {
    host: '0.0.0.0',
    port: 4000,
    strictPort: true,
  },
  build: {
    outDir: 'dist',
  },
  test: {
    environment: 'jsdom',
    globals: true,
    include: ['tests/**/*.{spec,test}.ts', 'src/**/*.{spec,test}.ts'],
  },
});
