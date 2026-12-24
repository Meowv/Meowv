import { csvParseRows, tsvParseRows } from 'd3';
import { richFormat } from './richFormat';
export function structuredText(name: string, text: string) {
  if (!text || text.length > 262144) return;
  if (/\.xml$/i.test(name)) {
    if (/<!DOCTYPE|<!ENTITY|<\?xml-stylesheet/i.test(text)) return;
    const xml = new DOMParser().parseFromString(text, 'application/xml');
    if (xml.querySelector('parsererror') || xml.getElementsByTagName('*').length > 3000) return;
    for (const el of xml.getElementsByTagName('*')) {
      if ((el.namespaceURI?.length ?? 0) > 256) return;
      for (const attr of el.attributes) if ((attr.namespaceURI?.length ?? 0) > 256) return;
    }
    // 只缩进纯元素内容，混合文本与保留空格的节点不动。
    const serialize = new XMLSerializer();
    function print(el: Element, depth: number): string {
      if (
        depth > 48 ||
        !el.children.length ||
        el.getAttribute('xml:space') === 'preserve' ||
        Array.from(el.childNodes).some(
          (n) => n.nodeType !== 1 && (n.nodeType !== 3 || n.textContent?.trim()),
        )
      )
        return serialize.serializeToString(el);
      const tag = serialize.serializeToString(el.cloneNode(false)).replace(/\s*\/>$/, '>');
      const pad = '  '.repeat(depth);
      return (
        tag +
        '\n' +
        Array.from(el.children, (child) => pad + '  ' + print(child, depth + 1)).join('\n') +
        '\n' +
        pad +
        '</' +
        el.tagName +
        '>'
      );
    }
    return {
      pretty: Array.from(xml.childNodes, (n) =>
        n === xml.documentElement ? print(xml.documentElement, 0) : serialize.serializeToString(n),
      ).join('\n'),
    };
  }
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
  return { pretty: out };
}
