import { BOOK_FORMATS } from './types/reader';
const directory = '/data/books/';
export const sample = 'MeowvOS 阅读指南.txt';
export function supportedName(name: unknown): name is string {
  return (
    typeof name === 'string' &&
    name.length <= 200 &&
    !/[\\/%?#]/.test(name) &&
    !name.startsWith('.') &&
    BOOK_FORMATS.some((ext) => name.toLowerCase().endsWith('.' + ext))
  );
}
export function catalog(text: string) {
  const names = new Set<string>();
  // 仅解析目录中的相对文件名，不挂载服务端返回的 HTML。
  for (const hit of text.matchAll(/<a\s+[^>]*?href=["']([^"']+)["']/gi)) {
    try {
      const name = decodeURIComponent(hit[1].replaceAll('&amp;', '&'));
      if (supportedName(name) && name !== sample) names.add(name);
    } catch {
      continue;
    }
    if (names.size >= 500) break;
  }
  return [...names];
}
async function bytes(name: string, limit: number, signal: AbortSignal) {
  const response = await fetch(directory + encodeURIComponent(name), {
    redirect: 'error',
    signal,
    credentials: 'omit',
    mode: 'same-origin',
  });
  if (
    !response.ok ||
    !response.body ||
    Number(response.headers.get('content-length')) > limit ||
    (name && response.headers.get('content-type')?.includes('text/html'))
  )
    throw new Error();
  const reader = response.body.getReader();
  const chunks: BlobPart[] = [];
  let total = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > limit) {
      await reader.cancel();
      throw new Error();
    }
    chunks.push(value);
  }
  return new Blob(chunks);
}
export async function listBooks(signal: AbortSignal) {
  return catalog(await (await bytes('', 1024 * 1024, signal)).text());
}
export async function builtinFile(name: string, signal: AbortSignal) {
  if (!supportedName(name)) throw new Error();
  const data =
    name === sample
      ? '第一章 翻页与定位\n方向键、空格和 PageDown 都可以向后翻页。输入页码后按回车，可直接跳到指定页。\n第二章 选择阅读方式\n打开排版调整字体、行距和纸张。按 F 进入沉浸阅读，按 Esc 返回。\n第三章 继续阅读\n书架会记住你的阅读位置。还可以把“继续阅读”小组件放在桌面上。'
      : await bytes(name, (/\.(txt|fb2)$/i.test(name) ? 16 : 256) * 1024 ** 2, signal);
  return new File([data], name, { lastModified: 0 });
}
