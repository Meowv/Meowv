import { readText } from '@/core/files/text';
import type { MindElixirData, NodeObj } from 'mind-elixir';
import {
  ZipReader,
  BlobReader,
  TextWriter,
  ZipWriter,
  BlobWriter,
  TextReader,
} from '@zip.js/zip.js';
import { sanitizeMindLink } from './security';
import { DEFAULT_MIND_SETTINGS, type MindDocumentSettings } from './types';
import { MIND_THEME_OPTIONS } from './theme';
import type { DocumentAssets, DocumentInfo } from '@/core/files/documentStore';
export const MAX_MIND_BYTES = 12 * 1024 ** 2;
export type MapContent = { settings: MindDocumentSettings } & (
  { type: 'visual'; visualData: MindElixirData } | { type: 'markdown'; markdown: string }
);
function check(ok: unknown): asserts ok {
  if (!ok) throw new Error('导图数据无效或超过限制');
}
function fields(obj: unknown, keys: string) {
  check(
    typeof obj === 'object' &&
      obj &&
      !Array.isArray(obj) &&
      Object.keys(obj).every((k) => keys.split(' ').includes(k)),
  );
}
function safeStyle(value: unknown) {
  return (
    typeof value === 'string' &&
    value.length < 180 &&
    !/[<>{};\\@]|url\s*\(|image-set|expression|:\/\//i.test(value)
  );
}
export function validateTree(data: MindElixirData) {
  fields(data, 'nodeData arrows summaries direction theme compact');
  const ids = new Set<string>();
  let images = 0;
  function visit(n: NodeObj, d: number) {
    check(d <= 48 && ids.size < 2000);
    fields(
      n,
      'id topic children style tags icons hyperLink expanded direction image branchColor note',
    );
    check(typeof n.id === 'string' && /^[\w-]{1,128}$/.test(n.id) && !ids.has(n.id));
    ids.add(n.id);
    check(typeof n.topic === 'string' && n.topic.length <= 4096 && !/<\/?[a-z]/i.test(n.topic));
    if (n.direction !== undefined) check([0, 1].includes(n.direction));
    if (n.expanded !== undefined) check(typeof n.expanded === 'boolean');
    if (n.hyperLink !== undefined)
      check(
        typeof n.hyperLink === 'string' &&
          /^https?:\/\//i.test(n.hyperLink) &&
          sanitizeMindLink(n.hyperLink),
      );
    if (n.note !== undefined) check(typeof n.note === 'string' && !/[<>]/.test(n.note));
    if (n.branchColor) check(safeStyle(n.branchColor));
    if (n.style) {
      fields(
        n.style,
        'fontSize fontFamily color background fontWeight width border textDecoration',
      );
      check(Object.values(n.style).every(safeStyle));
    }
    if (n.image) {
      fields(n.image, 'url width height fit');
      check(
        ++images <= 30 &&
          n.image.width > 0 &&
          n.image.width <= 4096 &&
          n.image.height > 0 &&
          n.image.height <= 4096 &&
          n.image.url.length <= 3000000 &&
          /^data:image\/(png|jpeg|webp);base64,[a-z0-9+/]+=*$/i.test(n.image.url),
      );
    }
    for (const list of [n.icons, n.tags])
      if (list) check(Array.isArray(list) && list.length <= 50 && list.every(safeStyle));
    if (n.children !== undefined) {
      check(Array.isArray(n.children));
      for (const child of n.children) visit(child, d + 1);
    }
  }
  visit(data.nodeData, 0);
  for (const lines of [data.arrows, data.summaries]) {
    if (!lines) continue;
    check(Array.isArray(lines) && lines.length <= 2000);
    for (const edge of lines) {
      fields(edge, 'id label from to delta1 delta2 bidirectional style parent start end');
      check(
        typeof edge.id === 'string' &&
          /^[\w-]{1,128}$/.test(edge.id) &&
          typeof edge.label === 'string' &&
          !/[<>]/.test(edge.label),
      );
      if ('from' in edge) check(ids.has(edge.from) && ids.has(edge.to));
      else
        check(ids.has(edge.parent) && Number.isInteger(edge.start) && Number.isInteger(edge.end));
      if (edge.style) {
        fields(edge.style, 'stroke strokeWidth strokeDasharray opacity labelColor');
        check(Object.values(edge.style).every((v) => Number.isFinite(v) || safeStyle(v)));
      }
    }
  }
  // 只应用内置主题，避免外部 CSS 进入编辑器。
  const { nodeData, arrows, summaries, compact } = data;
  return { nodeData, arrows, summaries, compact };
}
function settings(value?: MindDocumentSettings) {
  if (!value) return { ...DEFAULT_MIND_SETTINGS };
  fields(value, 'themeId direction background exportScale exportBackground');
  check(
    MIND_THEME_OPTIONS.some((t) => t.id === value.themeId) &&
      ['left', 'right', 'both', 'down'].includes(value.direction) &&
      [1, 2, 3].includes(value.exportScale) &&
      ['transparent', 'document'].includes(value.exportBackground) &&
      /^#[a-f\d]{6}$/i.test(value.background),
  );
  return value;
}
export function checkOutline(s: string) {
  check(
    typeof s === 'string' &&
      s.length <= 200000 &&
      !s.includes('\0') &&
      s.split('\n').length <= 1900 &&
      !/^\s{80,}\S/m.test(s),
  );
}
export async function readMind(file: File): Promise<MapContent> {
  check(file.size <= MAX_MIND_BYTES);
  if (/\.md$/i.test(file.name)) {
    const markdown = (await readText(file)).text;
    checkOutline(markdown);
    return { type: 'markdown', markdown, settings: settings() };
  }
  if (/\.json$/i.test(file.name)) {
    const doc = JSON.parse((await readText(file)).text);
    if (doc.nodeData)
      return { type: 'visual', visualData: validateTree(doc), settings: settings() };
    fields(
      doc,
      'schemaVersion type title createdAt updatedAt id lastOpenedAt settings markdown visualData',
    );
    // 旧版导出的 JSON 可能仅包一层 visualData，仍执行完整的树和字段校验。
    check(doc.schemaVersion === 1 || doc.schemaVersion === undefined);
    if (doc.schemaVersion === undefined && doc.type === undefined && doc.visualData)
      doc.type = 'visual';
    if (doc.type === 'markdown') {
      checkOutline(doc.markdown);
      return { type: 'markdown', markdown: doc.markdown, settings: settings(doc.settings) };
    }
    check(doc.type === 'visual');
    return {
      type: 'visual',
      visualData: validateTree(doc.visualData),
      settings: settings(doc.settings),
    };
  }
  const reader = new ZipReader(new BlobReader(file));
  try {
    const entries = await reader.getEntries();
    check(
      entries.length === 2 &&
        entries.reduce((total, e) => total + e.uncompressedSize, 0) <= MAX_MIND_BYTES &&
        entries.every((e) => !e.directory && !e.encrypted && e.uncompressedSize <= MAX_MIND_BYTES),
    );
    async function read(name: string) {
      const entry = entries.find((e) => e.filename === name);
      check(entry && !entry.directory);
      return entry.getData(new TextWriter(), { checkSignature: true });
    }
    const meta = JSON.parse(await read('manifest.json'));
    fields(meta, 'format formatVersion app documentType title createdAt contentFile settings');
    check(
      meta.format === 'mind' &&
        meta.formatVersion === 1 &&
        typeof meta.title === 'string' &&
        meta.title.length <= 120,
    );
    const options = settings(meta.settings);
    if (meta.documentType === 'markdown' && meta.contentFile === 'content.md') {
      const markdown = await read('content.md');
      checkOutline(markdown);
      return { type: 'markdown', markdown, settings: options };
    }
    check(meta.documentType === 'visual' && meta.contentFile === 'map.json');
    return {
      type: 'visual',
      visualData: validateTree(JSON.parse(await read('map.json'))),
      settings: options,
    };
  } finally {
    await reader.close();
  }
}
export async function writeMind(doc: MapContent, { title, createdAt }: DocumentInfo, ext: string) {
  const clean = doc.type === 'visual' ? { ...doc, visualData: validateTree(doc.visualData) } : doc;
  if (clean.type === 'markdown') checkOutline(clean.markdown);
  const json = new Blob([JSON.stringify({ schemaVersion: 1, title, ...clean })], {
    type: 'application/json',
  });
  check(json.size <= MAX_MIND_BYTES);
  if (ext === 'json') return json;
  const contentFile = clean.type === 'visual' ? 'map.json' : 'content.md';
  const manifest = JSON.stringify({
    format: 'mind',
    formatVersion: 1,
    app: 'MeowvOS',
    documentType: doc.type,
    title,
    createdAt: new Date(createdAt).toISOString(),
    contentFile,
    settings: doc.settings,
  });
  const body = clean.type === 'visual' ? JSON.stringify(clean.visualData) : clean.markdown;
  check(new Blob([manifest, body]).size <= MAX_MIND_BYTES);
  const zip = new ZipWriter(new BlobWriter('application/zip'));
  await zip.add('manifest.json', new TextReader(manifest));
  await zip.add(contentFile, new TextReader(body));
  const output = await zip.close();
  check(output.size <= MAX_MIND_BYTES);
  return output;
}

function eachNode(map: MapContent, visit: (node: NodeObj) => void) {
  if (map.type !== 'visual') return;
  const queue = [map.visualData.nodeData];
  while (queue.length) {
    const n = queue.pop()!;
    visit(n);
    queue.push(...(n.children ?? []));
  }
}
export const mapAssets: DocumentAssets<MapContent> = {
  separate(input) {
    const content = structuredClone(input),
      assets: Record<string, string> = Object.create(null);
    eachNode(content, (node) => {
      if (node.image) {
        assets[node.id] = node.image.url;
        node.image.url = '';
      }
    });
    return { content, assets };
  },
  restore(content, assets) {
    eachNode(content, (node) => {
      if (node.image) {
        check(Object.hasOwn(assets, node.id));
        node.image.url = assets[node.id];
      }
    });
    if (content.type === 'visual') validateTree(content.visualData);
    return content;
  },
};
