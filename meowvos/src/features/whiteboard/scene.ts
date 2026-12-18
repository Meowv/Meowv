import { readText } from '@/core/files/text';
import { validateRasterDataUrl } from './raster';

export { validateRasterBlob } from './raster';
export { normalizeLocalImage } from './imageImport';

const maxSceneBytes = 24 * 1024 ** 2;
const maxLibraryBytes = 5 * 1024 ** 2;
const maxElements = 10000;
const maxPoints = 250000;
const maxCoordinate = 1000000;
const maxText = 200000;
const allowed = new Set([
  'rectangle',
  'ellipse',
  'diamond',
  'text',
  'arrow',
  'line',
  'draw', // legacy Excalidraw linear element
  'freedraw',
  'image',
  'frame',
  'selection',
]);

export const emptyScene = JSON.stringify({
  type: 'excalidraw',
  version: 2,
  elements: [],
  appState: {},
  files: {},
});

type RecordValue = Record<string, unknown>;
const text = (v: unknown, max = maxText): v is string => typeof v === 'string' && v.length <= max;
const number = (v: unknown, min = -maxCoordinate, max = maxCoordinate): v is number =>
  typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
const id = (v: unknown): v is string =>
  text(v, 128) &&
  v.length > 0 &&
  !(v in Object.prototype) &&
  [...v].every((c) => c.charCodeAt(0) >= 32 && c.charCodeAt(0) !== 127);
const flag = (v: unknown) => typeof v === 'boolean';
const point = (v: unknown) => Array.isArray(v) && v.length === 2 && v.every((c) => number(c));
const color = (v: unknown) =>
  text(v, 64) && /^(?:#[\da-f]{3,8}|[a-z]+|rgba?\([\d., %]+\))$/i.test(v);
const oneOf = (v: unknown, choices: string) => text(v, 64) && choices.split(' ').includes(v);
const enumeration = (choices: string) => (v: unknown) => oneOf(v, choices);
const optional = (v: unknown, valid: (v: unknown) => boolean) => v == null || valid(v);
const list = (v: unknown, max: number, valid: (v: unknown) => boolean) =>
  Array.isArray(v) && v.length <= max && v.every(valid);

function record(value: unknown): value is RecordValue {
  if (value === null || typeof value !== 'object') return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function hasOnly(value: unknown, fields: Record<string, (v: unknown) => boolean>) {
  return (
    record(value) &&
    Object.entries(value).every(([k, v]) => Object.hasOwn(fields, k) && optional(v, fields[k]))
  );
}

const binding = (v: unknown) =>
  record(v) &&
  id(v.elementId) &&
  hasOnly(v, { elementId: id, focus: number, gap: number, fixedPoint: point });

const arrowhead = enumeration(
  'arrow bar dot circle circle_outline triangle triangle_outline diamond diamond_outline crowfoot_one crowfoot_many crowfoot_one_or_many',
);

const baseFields = {
  id,
  type: (v: unknown) => typeof v === 'string' && allowed.has(v),
  x: number,
  y: number,
  width: number,
  height: number,
  angle: number,
  backgroundColor: color,
  strokeColor: color,
  version: (v: unknown) => number(v, 0, Number.MAX_SAFE_INTEGER),
  versionNonce: (v: unknown) => number(v, -0x80000000, 0xffffffff),
  seed: (v: unknown) => number(v, -0x80000000, 0xffffffff),
  index: (v: unknown) => text(v, 128) && /^[a-z\d]+$/i.test(v),
  isDeleted: flag,
  locked: flag,
  opacity: (v: unknown) => number(v, 0, 100),
  roughness: (v: unknown) => number(v, 0, 10),
  strokeWidth: (v: unknown) => number(v, 0.25, 128),
  fillStyle: enumeration('hachure cross-hatch solid zigzag zigzag-line dots dashed'),
  strokeStyle: enumeration('solid dashed dotted'),
  strokeSharpness: enumeration('round sharp'),
  groupIds: (v: unknown) => list(v, 128, id),
  frameId: id,
  roundness: (v: unknown) =>
    record(v) &&
    (v.type === 1 || v.type === 2 || v.type === 3) &&
    hasOnly(v, { type: () => true, value: (r) => number(r, 0, maxCoordinate) }),
  boundElements: (v: unknown) =>
    list(
      v,
      maxElements,
      (b) =>
        record(b) &&
        id(b.id) &&
        oneOf(b.type, 'arrow text') &&
        hasOnly(b, { id, type: enumeration('arrow text') }),
    ),
  boundElementIds: (v: unknown) => list(v, maxElements, id),
  updated: (v: unknown) => number(v, 0, Number.MAX_SAFE_INTEGER),
  link: (v: unknown) => v === '',
};

const linear = {
  points: (v: unknown) => list(v, 50000, point),
  lastCommittedPoint: point,
  startBinding: binding,
  endBinding: binding,
  startArrowhead: arrowhead,
  endArrowhead: arrowhead,
};

const textFields = {
  text: (v: unknown) => text(v),
  originalText: (v: unknown) => text(v),
  rawText: (v: unknown) => text(v), // not kept by Excalidraw restore
  font: (v: unknown) => text(v, 128) && /^\d{1,3}(?:\.\d+)?px [a-z\d ,"-]+$/i.test(v),
  fontSize: (v: unknown) => number(v, 1, 1024),
  fontFamily: (v: unknown) => number(v, 0, 255),
  lineHeight: (v: unknown) => number(v, 0.1, 10),
  textAlign: enumeration('left center right'),
  verticalAlign: enumeration('top middle bottom'),
  containerId: id,
  autoResize: flag,
  baseline: number, // legacy Excalidraw text metrics
};

const cropFields = {
  x: number,
  y: number,
  width: number,
  height: number,
  naturalWidth: number,
  naturalHeight: number,
};

const typeFields: Record<string, Record<string, (v: unknown) => boolean>> = {
  line: linear,
  draw: linear,
  arrow: {
    ...linear,
    elbowed: flag,
    startIsSpecial: flag,
    endIsSpecial: flag,
    fixedSegments: (v) =>
      list(
        v,
        50000,
        (s) =>
          record(s) &&
          point(s.start) &&
          point(s.end) &&
          number(s.index, 0, 50000) &&
          hasOnly(s, { start: point, end: point, index: number }),
      ),
  },
  text: textFields,
  freedraw: {
    points: linear.points,
    lastCommittedPoint: point,
    pressures: (v) => list(v, 50000, (n) => number(n, 0, 1)),
    simulatePressure: flag,
  },
  image: {
    fileId: id,
    status: enumeration('pending saved error'),
    scale: (v) => Array.isArray(v) && v.length === 2 && v.every((n) => n === 1 || n === -1),
    crop: (v) =>
      record(v) && hasOnly(v, cropFields) && Object.keys(cropFields).every((k) => number(v[k])),
  },
  frame: { name: (v) => text(v, 1024) },
};

function sceneElements(items: unknown, allowImages: boolean, stripExtra: boolean) {
  if (!Array.isArray(items) || items.length > maxElements) throw new Error('元素过多');
  const ids = new Set<string>();
  let points = 0;
  let references = 0;
  return items.map((input): RecordValue => {
    // 旧版魔法框的绘图容器可作为普通框保留，不带生成能力或元数据。
    const value =
      stripExtra && record(input) && input.type === 'magicframe'
        ? { ...input, type: 'frame' }
        : input;
    if (
      !record(value) ||
      !id(value.id) ||
      ids.has(value.id) ||
      typeof value.type !== 'string' ||
      !allowed.has(value.type) ||
      (value.type === 'image' && !allowImages) ||
      (value.link != null && value.link !== '') ||
      (record(value.customData) && value.customData.embed != null)
    )
      throw new Error('不支持外链或嵌入内容');
    ids.add(value.id);
    if (!number(value.x) || !number(value.y) || !number(value.width) || !number(value.height))
      throw new Error('元素尺寸无效');
    if (value.type === 'text' && !text(value.text)) throw new Error('文本无效');
    if (value.type === 'image' && !id(value.fileId)) throw new Error('图片标识无效');
    if (oneOf(value.type, 'line draw arrow freedraw') && !list(value.points, 50000, point))
      throw new Error('路径无效');
    if (
      value.type === 'freedraw' &&
      value.simulatePressure === false &&
      (!Array.isArray(value.pressures) ||
        value.pressures.length !== (value.points as unknown[]).length)
    )
      throw new Error('路径无效');
    for (const key of ['points', 'fixedSegments', 'pressures'])
      if (Array.isArray(value[key])) points += value[key].length;
    for (const key of ['groupIds', 'boundElements', 'boundElementIds'])
      if (Array.isArray(value[key])) references += value[key].length;
    if (points > maxPoints || references > maxPoints) throw new Error('元素过多');

    const result: RecordValue = {};
    const extra = typeFields[value.type];
    for (const [key, field] of Object.entries(value)) {
      if (key === 'customData') {
        if (!stripExtra && field != null) throw new Error('不支持自定义内容');
        continue;
      }
      const validate = Object.hasOwn(baseFields, key)
        ? baseFields[key as keyof typeof baseFields]
        : extra && Object.hasOwn(extra, key)
          ? extra[key]
          : undefined;
      if (!validate) {
        if (!stripExtra) throw new Error('元素字段无效');
        continue;
      }
      if (!optional(field, validate)) throw new Error('元素字段无效');
      result[key] = field;
    }
    return result;
  });
}

export function validateElements(items: unknown) {
  sceneElements(items, true, false);
}

function boundedText(value: string, bytes: number) {
  if (value.length > bytes || (value.length > bytes / 4 && new Blob([value]).size > bytes))
    throw new Error('文档过大');
  return value;
}

function sceneFiles(value: unknown, stripExtra: boolean) {
  if (!record(value) || Object.keys(value).length > 64) throw new Error('附件过多');
  let pixels = 0;
  let bytes = 0;
  return Object.fromEntries(
    Object.entries(value).map(([key, file]) => {
      if (!id(key) || !record(file) || key !== file.id) throw new Error('附件格式无效');
      pixels += validateRasterDataUrl(file.mimeType, file.dataURL);
      bytes += (file.dataURL as string).length;
      if (pixels > 64000000 || bytes > maxSceneBytes) throw new Error('附件过多');
      const metadata = {
        created: (v: unknown) => number(v, 0, Number.MAX_SAFE_INTEGER),
        lastRetrieved: (v: unknown) => number(v, 0, Number.MAX_SAFE_INTEGER),
        version: (v: unknown) => number(v, 0, Number.MAX_SAFE_INTEGER),
      };
      const result = { id: key, mimeType: file.mimeType, dataURL: file.dataURL, created: 0 };
      for (const [k, v] of Object.entries(file)) {
        if (k === 'id' || k === 'mimeType' || k === 'dataURL') continue;
        if (!Object.hasOwn(metadata, k)) {
          if (!stripExtra) throw new Error('附件字段无效');
          continue;
        }
        if (v != null) {
          if (!metadata[k as keyof typeof metadata](v)) throw new Error('附件字段无效');
          Object.assign(result, { [k]: v });
        }
      }
      return [key, result];
    }),
  );
}

function checkImageReferences(elements: RecordValue[], files: RecordValue) {
  for (const el of elements)
    if (el.type === 'image' && !Object.hasOwn(files, el.fileId as string))
      throw new Error('图片缺失');
}

export function parseScene(text: string) {
  const scene: unknown = JSON.parse(boundedText(text, maxSceneBytes));
  if (!record(scene) || scene.type !== 'excalidraw' || scene.version !== 2)
    throw new Error('白板格式无效');
  const elements = sceneElements(scene.elements, true, true);
  const files = sceneFiles(scene.files ?? {}, true);
  checkImageReferences(elements, files);
  const { viewBackgroundColor, scrollX, scrollY, zoom, gridSize } = record(scene.appState)
    ? scene.appState
    : {};
  const appState = {
    viewBackgroundColor:
      typeof viewBackgroundColor === 'string' && /^#[0-9a-f]{3,8}$/i.test(viewBackgroundColor)
        ? viewBackgroundColor
        : '#ffffff',
    scrollX: number(scrollX) ? scrollX : 0,
    scrollY: number(scrollY) ? scrollY : 0,
    zoom: {
      value: record(zoom) && number(zoom.value, 0.1, 30) ? zoom.value : 1,
    },
    gridSize: number(gridSize, 1, 1000) ? gridSize : null,
  };
  return { type: 'excalidraw', version: 2, elements, appState, files };
}

export async function readScene(file: File) {
  if (file.size > maxSceneBytes) throw new Error('文档过大');
  return JSON.stringify(parseScene((await readText(file)).text));
}

export function parseLibrary(text: string) {
  const doc: unknown = JSON.parse(boundedText(text, maxLibraryBytes));
  if (!record(doc) || doc.type !== 'excalidrawlib' || (doc.version !== 1 && doc.version !== 2))
    throw new Error('素材库格式无效');
  const items = doc.libraryItems ?? doc.library;
  if (!Array.isArray(items) || items.length > 300) throw new Error('素材过多');
  let count = 0;
  const ids = new Set<string>();
  const libraryItems = items.map((item) => {
    if (Array.isArray(item) && doc.version === 1) {
      count += item.length;
      if (count > maxElements) throw new Error('元素过多');
      return sceneElements(item, false, true);
    }
    if (
      !record(item) ||
      !Array.isArray(item.elements) ||
      !optional(item.id, (v) => id(v) && !ids.has(v)) ||
      !optional(item.status, enumeration('published unpublished')) ||
      !optional(item.created, (v) => number(v, 0, Number.MAX_SAFE_INTEGER)) ||
      !optional(item.name, (v) => v === '' || (typeof v === 'string' && v.length <= 1024))
    )
      throw new Error('素材格式无效');
    count += item.elements.length;
    if (count > maxElements) throw new Error('元素过多');
    if (id(item.id)) ids.add(item.id);
    const { id: itemId, status, created, name } = item;
    return {
      id: itemId,
      status,
      created,
      name,
      elements: sceneElements(item.elements, false, true),
    };
  });
  return { type: 'excalidrawlib', version: doc.version, libraryItems };
}

export async function readLibrary(file: Blob) {
  if (file.size > maxLibraryBytes) throw new Error('文档过大');
  return JSON.stringify(parseLibrary((await readText(file)).text));
}

export function validateSceneClipboard(data: {
  elements?: unknown;
  files?: unknown;
  text?: unknown;
  mixedContent?: unknown;
  programmaticAPI?: unknown;
}) {
  const textOnly = (value: unknown, limit: number) =>
    text(value, limit) && !/<\s*svg(?:\s|>|\/)/i.test(value);
  if (
    data.programmaticAPI ||
    !optional(data.text, (v) => textOnly(v, maxText)) ||
    !optional(data.mixedContent, (v) =>
      list(
        v,
        1000,
        (node) => record(node) && node.type === 'text' && textOnly(node.value, maxText / 10),
      ),
    )
  )
    throw new Error('不支持外链或嵌入内容');
  if (data.elements != null || data.files != null) {
    const elements = sceneElements(data.elements ?? [], true, false);
    const files = sceneFiles(data.files ?? {}, false);
    checkImageReferences(elements, files);
  }
}
