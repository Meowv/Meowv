import { tableSample, subtitles, uncomment } from './textFormats';
import { richFormat } from './richFormat';
export interface TreeItem {
  label: string;
  children?: TreeItem[];
  end?: string;
}
// 格式化器只在结构边界插入换行，保留重复键及数字原始字面量。
function jsonTree(pretty: string) {
  const lines = pretty.split('\n');
  if (lines.length > 5000) return;
  const root: TreeItem = { label: '', children: [] };
  const stack = [root];
  for (const line of lines) {
    const label = line.trim();
    if (!label) continue;
    if (/^[}\]]/.test(label)) {
      stack.pop()!.end = label;
      continue;
    }
    const item: TreeItem = { label };
    stack.at(-1)!.children!.push(item);
    if (/[{\[]$/.test(label)) {
      item.children = [];
      stack.push(item);
    }
  }
  return root.children;
}

export interface StructuredPreview {
  rows?: string[][];
  sampled?: boolean;
  pretty?: string;
  tree?: TreeItem[];
  lines?: boolean;
  format?: string;
}
export function structuredText(
  name: string,
  text: string,
  complete = true,
): StructuredPreview | undefined {
  if (!complete) return /\.[ct]sv$/i.test(name) ? tableSample(name, text, false) : undefined;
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
    function print(el: Element, depth: number, nodes: TreeItem[]): string {
      if (
        depth > 48 ||
        !el.children.length ||
        el.getAttribute('xml:space') === 'preserve' ||
        Array.from(el.childNodes).some(
          (n) => n.nodeType !== 1 && (n.nodeType !== 3 || n.textContent?.trim()),
        )
      ) {
        const label = serialize.serializeToString(el);
        nodes.push({ label });
        return label;
      }
      const tag = serialize.serializeToString(el.cloneNode(false)).replace(/\s*\/>$/, '>');
      const children: TreeItem[] = [];
      nodes.push({ label: tag, children, end: '</' + el.tagName + '>' });
      const pad = '  '.repeat(depth);
      return (
        tag +
        '\n' +
        Array.from(el.children, (child) => pad + '  ' + print(child, depth + 1, children)).join(
          '\n',
        ) +
        '\n' +
        pad +
        '</' +
        el.tagName +
        '>'
      );
    }
    const tree: TreeItem[] = [];
    return {
      tree,
      pretty: Array.from(xml.childNodes, (n) => {
        if (n === xml.documentElement) return print(xml.documentElement, 0, tree);
        const label = serialize.serializeToString(n);
        tree.push({ label });
        return label;
      }).join('\n'),
    };
  }
  const format = richFormat(name);
  if (format && text.length <= 65536) return { format };
  if (/\.[ct]sv$/i.test(name)) return tableSample(name, text, true);
  if (/\.(srt|vtt)$/i.test(name)) return subtitles(text);
  if (/\.(jsonl|ndjson)$/i.test(name)) {
    const tree: TreeItem[] = [];
    const lines = text.split(/\r?\n/);
    if (lines.length > 2000) return;
    let budget = 5000;
    for (const [index, line] of lines.entries()) {
      if (!line.trim()) continue;
      const item = formatJson(line);
      budget -= item?.pretty.split('\n').length ?? 1;
      if (budget < 0) return;
      tree.push(
        item?.tree
          ? { label: '#' + (index + 1), children: item.tree }
          : { label: '#' + (index + 1) + ' ⚠ ' + line },
      );
    }
    return { tree, lines: true };
  }
  if (!/\.jsonc?$/i.test(name)) return;
  return formatJson(/\.jsonc$/i.test(name) ? uncomment(text) : text);
}
function formatJson(text: string) {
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
  return { pretty: out, tree: jsonTree(out) };
}
