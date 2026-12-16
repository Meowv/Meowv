import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { excalidrawZh } from './src/i18n/excalidraw.ts';
import type { Plugin } from 'vite';

export const whiteboardEntry = 'src/features/whiteboard/frame.html';
const framePath = 'assets/whiteboard/frame.html';

export function whiteboardAssets(): Plugin {
  const root = new URL('./node_modules/@excalidraw/excalidraw/dist/prod/fonts/', import.meta.url);
  const fonts = new Map(
    readdirSync(fileURLToPath(root), { recursive: true, encoding: 'utf8' })
      .filter((f) => f.endsWith('.woff2'))
      .map((f) => ['assets/whiteboard/fonts/' + f, new URL(f, root)]),
  );
  return {
    name: 'meowv-whiteboard-assets',
    // 生产包和 Vite 预构建包都以具名变量导出默认词典。仅填补缺项，保留上游翻译。
    transform(code, id) {
      if (!/\/zh-CN-[\w-]+\.js(?:\?|$)/.test(id) || !code.includes('bindTextToElement')) return;
      const target = code.match(/(\w+)\s+as\s+default\b/)?.[1];
      if (!target) this.error('无法识别白板中文语言包，请检查 Excalidraw 版本。');
      const additions: string[] = [];
      function supplement(path: string, entries: Record<string, unknown>) {
        for (const [key, value] of Object.entries(entries)) {
          const field = path + '.' + key;
          if (typeof value === 'string')
            additions.push(field + ' ??= ' + JSON.stringify(value) + ';');
          else {
            additions.push(field + ' ??= {};');
            supplement(field, value as Record<string, unknown>);
          }
        }
      }
      supplement(target, excalidrawZh);
      return { code: code + '\n' + additions.join('\n'), map: null };
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const path = req.url?.split('?')[0].slice(1);
        if (path === framePath) {
          req.url = req.url?.replace(framePath, whiteboardEntry);
          return next();
        }
        const font = path && fonts.get(path);
        if (!font) return next();
        res.setHeader('Content-Type', 'font/woff2');
        res.end(readFileSync(font));
      });
    },
    generateBundle: {
      // 等 Vite 处理完 HTML 中的脚本和样式，再调整入口的发布路径。
      order: 'post',
      handler(_, bundle) {
        const frame = bundle[whiteboardEntry];
        if (frame?.type !== 'asset') this.error('未找到白板 HTML 构建产物');
        delete bundle[whiteboardEntry];
        this.emitFile({ type: 'asset', fileName: framePath, source: frame.source });
        for (const [fileName, file] of Array.from(fonts))
          this.emitFile({ type: 'asset', fileName, source: readFileSync(file) });
      },
    },
  };
}
