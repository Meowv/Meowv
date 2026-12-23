import type { FileEntry } from '@zip.js/zip.js';

// 仅处理白名单中的正文部件，不跟随关系、加载嵌入对象或执行公式。
export type OfficePart = { name: string; lines: string[] };
const xmlBudget = 4 * 1024 ** 2;
const outputBudget = 512 * 1024;
const nodes = (root: Document | Element, name: string) =>
  Array.from(root.getElementsByTagNameNS('*', name));
const runs = (node: Element) =>
  nodes(node, 't')
    .map((t) => t.textContent)
    .join('');

export async function readOffice(entries: FileEntry[], extension: string, signal: AbortSignal) {
  const pattern =
    extension === 'docx'
      ? /^word\/document\.xml$/
      : extension === 'pptx'
        ? /^ppt\/slides\/slide\d+\.xml$/
        : /^xl\/worksheets\/sheet\d+\.xml$/;
  const parts = entries
    .filter((e) => pattern.test(e.filename))
    .sort((a, b) => a.filename.localeCompare(b.filename, 'en', { numeric: true }));
  if (!parts.length) throw new Error();
  if (parts.length > 100) throw new RangeError();
  let remaining = xmlBudget;
  async function load(entry: FileEntry) {
    signal.throwIfAborted();
    if (entry.encrypted) throw new Error();
    if (entry.uncompressedSize > remaining) throw new RangeError();
    const decoder = new TextDecoder('utf-8', { fatal: true });
    let xml = '';
    await entry.getData(
      new WritableStream<Uint8Array>({
        write(chunk) {
          remaining -= chunk.byteLength;
          if (remaining < 0) throw new RangeError();
          xml += decoder.decode(chunk, { stream: true });
        },
      }),
      { signal, checkSignature: true },
    );
    signal.throwIfAborted();
    xml += decoder.decode();
    if (/<!DOCTYPE|<!ENTITY|<\?xml-stylesheet/i.test(xml)) throw new Error();
    // 限制元素数量及嵌套深度，避免体积很小的 XML 构造庞大的节点树。
    if (xml.split('<', 100002).length > 100001) throw new RangeError();
    const doc = new DOMParser().parseFromString(xml, 'application/xml');
    if (doc.querySelector('parsererror')) throw new Error();
    function checkDepth(node: Element, depth: number) {
      if (depth > 64) throw new RangeError();
      for (let child = node.firstElementChild; child; child = child.nextElementSibling)
        checkDepth(child, depth + 1);
    }
    checkDepth(doc.documentElement, 1);
    return doc;
  }
  const strings =
    extension === 'xlsx' && entries.find((e) => e.filename === 'xl/sharedStrings.xml');
  const shared = strings ? nodes(await load(strings), 'si').map(runs) : [];
  const result: OfficePart[] = [];
  let available = outputBudget;
  let count = 0;
  for (const part of parts) {
    const doc = await load(part);
    const lines: string[] = [];
    for (const node of nodes(doc, extension === 'xlsx' ? 'c' : 'p')) {
      if (++count > 10000) throw new RangeError();
      let value: string;
      if (extension === 'xlsx') {
        const type = node.getAttribute('t');
        const cached = nodes(node, 'v')[0]?.textContent ?? '';
        const text =
          type === 's' && /^\d+$/.test(cached)
            ? (shared[Number(cached)] ?? '')
            : type === 'inlineStr'
              ? runs(node)
              : cached;
        if (!text) continue;
        value = (node.getAttribute('r') ?? '') + '\t' + text;
      } else {
        value = runs(node);
      }
      if (!value) continue;
      available -= value.length;
      if (available < 0) throw new RangeError();
      lines.push(value);
    }
    if (lines.length) result.push({ name: part.filename.split('/').pop()!, lines });
  }
  if (!result.length) throw new Error();
  return result;
}
