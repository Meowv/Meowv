import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { zitiePlugin } from './vite/zitiePlugin.ts';

export default defineConfig({
  appType: 'mpa',
  plugins: [zitiePlugin(), react()],
  server: { port: 4002, strictPort: true },
  build: {
    assetsDir: 'zitie/assets',
    rolldownOptions: { input: 'zitie.html' },
  },
});
