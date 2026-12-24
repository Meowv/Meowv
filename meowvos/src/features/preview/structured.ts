import { csvParseRows, tsvParseRows } from 'd3';
import { richFormat } from './richFormat';
export function structuredText(name: string, text: string) {
  if (!text || text.length > 262144) return;
  const format = richFormat(name);
  if (format && text.length <= 65536) return { format };
  if (/\.[ct]sv$/i.test(name)) {
    const rows = /\.tsv$/i.test(name) ? tsvParseRows(text) : csvParseRows(text);
    if (
      rows.length &&
      rows.length <= 500 &&
      rows.every((row) => row.length <= 64) &&
      rows.reduce((n, row) => n + row.length, 0) <= 6000
    )
      return { rows };
  }
  if (!/\.json$/i.test(name)) return;
  try {
    JSON.parse(text);
  } catch {
    return;
  }
  // 只改变字符串外的空白，避免大整数、指数和同名键被重写。
  let depth = 0,
    quoted = false,
    escape = false,
    out = '';
  for (const char of text) {
    if (quoted) {
      out += char;
      if (escape) escape = false;
      else if (char === '\\') escape = true;
      else if (char === '"') quoted = false;
      continue;
    }
    if (char === '"') quoted = true;
    if (char === '{' || char === '[') {
      if (++depth > 64) return;
      out += char + '\n' + '  '.repeat(depth);
    } else if (char === '}' || char === ']') out += '\n' + '  '.repeat(--depth) + char;
    else if (char === ',') out += ',\n' + '  '.repeat(depth);
    else if (char === ':') out += ': ';
    else if (!/\s/.test(char)) out += char;
    if (out.length > 1024 * 1024) return;
  }
  return { json: out };
}
