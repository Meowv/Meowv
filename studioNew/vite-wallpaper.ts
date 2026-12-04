import { createReadStream, existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import type { Plugin } from 'vite';

const legacyCatalog = fileURLToPath(new URL('../studio/public/data/', import.meta.url));
const keyFile = fileURLToPath(new URL('../.wallpaper-key', import.meta.url));

export function wallpaperCatalog(): Plugin {
  let isDevelopment = false;
  return {
    name: 'studio-new-wallpaper-catalog',
    config(_, env) {
      isDevelopment = env.command === 'serve';
      const key =
        process.env.VITE_WALLPAPER_KEY ??
        (existsSync(keyFile) ? readFileSync(keyFile, 'utf8').trim() : '');
      return key ? { define: { 'import.meta.env.VITE_WALLPAPER_KEY': JSON.stringify(key) } } : {};
    },
    configureServer(server) {
      if (!isDevelopment) return;
      server.middlewares.use((request, response, next) => {
        if (request.method !== 'GET' && request.method !== 'HEAD') return next();
        const match = /^\/data\/(wallpapers\.catalog(?:\.[a-z0-9.-]+\.bin|\.json))$/.exec(
          request.url?.split('?')[0] ?? '',
        );
        if (!match) return next();
        const file = join(legacyCatalog, match[1]!);
        if (!existsSync(file)) return next();
        response.setHeader(
          'Content-Type',
          file.endsWith('.json') ? 'application/json' : 'application/octet-stream',
        );
        response.setHeader(
          'Cache-Control',
          file.endsWith('.json') ? 'no-cache' : 'public, max-age=31536000, immutable',
        );
        if (request.method === 'HEAD') return response.end();
        createReadStream(file)
          .on('error', (error) => response.destroy(error))
          .pipe(response);
      });
    },
  };
}
