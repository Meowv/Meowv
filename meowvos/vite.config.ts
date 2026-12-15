import { fileURLToPath, URL } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import vue from '@vitejs/plugin-vue';
import { defineConfig } from 'vitest/config';
import { whiteboardFonts } from './vite-whiteboard.ts';
import { wallpaperCatalog } from './vite-wallpaper.ts';

export default defineConfig({
  plugins: [vue(), tailwindcss(), wallpaperCatalog(), whiteboardFonts()],
  // 预先发现按需加载的编辑器和解析依赖，避免开发中首次使用时触发整页重载。
  optimizeDeps: {
    include: [
      'monaco-editor/editor/editor.api.js',
      '@visimer/core',
      '@visimer/dom',
      '@visimer/monaco',
      'mind-elixir',
      'markmap-lib',
      'markmap-view',
      'react',
      'react-dom/client',
      '@excalidraw/excalidraw',
      'markdown-it',
      'mermaid',
      'd3',
      'jspdf',
      'html2canvas',
      'docx',
      'highlight.js/lib/common',
      'js-yaml',
      'minisearch',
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
    rollupOptions: {
      input: {
        whiteboard: fileURLToPath(new URL('./src/features/whiteboard/frame.html', import.meta.url)),
        index: fileURLToPath(new URL('./index.html', import.meta.url)),
      },
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    include: ['tests/**/*.{spec,test}.ts', 'src/**/*.{spec,test}.ts'],
  },
});
