import { fileURLToPath, URL } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import vue from '@vitejs/plugin-vue';
import { defineConfig } from 'vitest/config';
import { wallpaperCatalog } from './vite-wallpaper.ts';

export default defineConfig({
  plugins: [vue(), tailwindcss(), wallpaperCatalog()],
  // 预先发现按需加载的解析依赖，避免开发中首次使用时触发整页重载。
  optimizeDeps: {
    include: [
      '@microsoft/signalr',
      'markdown-it',
      'mermaid',
      'd3',
      'highlight.js/lib/common',
      'hls.js',
      'pdfjs-dist',
      'three',
      '@zumer/snapdom',
      'fflate',
      'foliate-js/epub.js',
      'foliate-js/fb2.js',
      'foliate-js/mobi.js',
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
