import { readText } from '@/core/files/text';
import { defaultT } from '@/i18n';
import { checkDiagram } from '@/core/mermaid/render';
import type { DocumentInfo } from '@/core/files/documentStore';
import { parseMermaidConfig, sanitizeMermaidConfig } from './config';
import { mermaidMmdText, mermaidDocumentJson, mermaidMarkdownText } from './export';
export interface Diagram {
  source: string;
  configText: string;
}
export function diagramError(message: string, lineCount: number) {
  const reported = Number(message.match(/\bline\s+(\d+)\b/i)?.[1]);
  if (reported > 0) {
    const line = Math.min(reported, Math.max(1, lineCount));
    return { line, message: defaultT('mermaid.parseLine', { line }) };
  }
  const known = ['mermaid.sizeError', 'mermaid.unsafeCode', 'mermaid.noSvg'].map((key) =>
    defaultT(key),
  );
  return {
    line: 0,
    message: known.find((text) => message.includes(text)) ?? defaultT('mermaid.renderError'),
  };
}
export function safeConfig(text: string) {
  if (text.length > 120000) throw new Error('配置过长');
  const parsed = parseMermaidConfig(text);
  if (parsed.error) throw new Error(parsed.error);
  return sanitizeMermaidConfig(parsed.value);
}
export async function readDiagram(file: File): Promise<Diagram> {
  if (file.size > 1500000) throw new Error();
  const text = (await readText(file)).text;
  let source = text,
    configText = '{}';
  if (/\.mermaid\.json$/i.test(file.name)) {
    const doc = JSON.parse(text);
    if (
      doc?.schemaVersion !== 1 ||
      typeof doc.id !== 'string' ||
      !doc.id ||
      doc.id.length > 200 ||
      typeof doc.title !== 'string' ||
      doc.title.length > 120 ||
      typeof doc.source !== 'string' ||
      typeof doc.configText !== 'string' ||
      !Number.isFinite(doc.createdAt) ||
      !Number.isFinite(doc.updatedAt) ||
      Object.keys(doc).some(
        (k) =>
          ![
            'schemaVersion',
            'id',
            'title',
            'source',
            'configText',
            'createdAt',
            'updatedAt',
          ].includes(k),
      )
    )
      throw new Error();
    ({ source, configText } = doc);
  } else {
    const header = text.match(
      /^%% meowv-studio-config\r?\n([\s\S]*?)\r?\n%% meowv-studio-config-end\r?\n\r?\n/,
    );
    if (header) {
      source = text.slice(header[0].length).replace(/\n$/, '');
      configText = header[1].replace(/^%% /gm, '');
    }
  }
  if (source.includes('\0')) throw new Error();
  checkDiagram(source);
  return { source, configText: JSON.stringify(safeConfig(configText), null, 2) };
}
export async function writeDiagram(
  { source, configText }: Diagram,
  { id, title, createdAt, updatedAt }: DocumentInfo,
  ext: string,
) {
  checkDiagram(source);
  const config = JSON.stringify(safeConfig(configText), null, 2);
  const text =
    ext === 'json'
      ? mermaidDocumentJson({
          schemaVersion: 1,
          id,
          title,
          createdAt,
          updatedAt,
          source,
          configText: config,
        })
      : ext === 'md'
        ? mermaidMarkdownText(source, config)
        : mermaidMmdText(source, config);
  return new Blob([text], {
    type: ext === 'json' ? 'application/json' : 'text/plain;charset=utf-8',
  });
}

// 导入为独立副本，不能把抽取出的图表写回整篇 Markdown。
export async function markdownDiagrams(file: File) {
  if (file.size > 4 * 1024 ** 2) throw new Error();
  const text = (await readText(file)).text;
  const { default: MarkdownIt } = await import('markdown-it');
  const lines = text.split(/\r?\n/);
  const blocks = new MarkdownIt({ html: true })
    .parse(text, {})
    .filter((token) => token.type === 'fence' && /^mermaid(?:\s|$)/i.test(token.info.trim()));
  return blocks.map((token) => {
    const index = token.map?.[0] ?? 0;
    let end = index - 1;
    while (end >= 0 && !lines[end].trim()) end--;
    let configText = '{}';
    if (lines[end]?.trim() === '-->') {
      let start = end - 1;
      while (
        start >= 0 &&
        end - start < 5000 &&
        lines[start].trim() !== '<!-- meowv-studio-config' &&
        lines[start].trim() !== '-->'
      )
        start--;
      if (lines[start]?.trim() === '<!-- meowv-studio-config')
        configText = lines.slice(start + 1, end).join('\n');
    }
    return { source: token.content.replace(/\n$/, ''), configText };
  });
}
