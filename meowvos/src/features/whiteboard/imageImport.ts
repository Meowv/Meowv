import { validateRasterBlob, validateRasterDataUrl } from './raster';

const ns = 'http://www.w3.org/2000/svg';
const xlink = 'http://www.w3.org/1999/xlink';
const xmlns = 'http://www.w3.org/2000/xmlns/';
const rawLimit = 10 * 1024 ** 2;
const pngLimit = 7.5 * 1024 ** 2 - 64; // leave room for base64 padding and the data URL prefix
const supported = new Set([
  'svg',
  'g',
  'path',
  'rect',
  'circle',
  'ellipse',
  'line',
  'polyline',
  'polygon',
  'text',
  'tspan',
  'defs',
  'clipPath',
  'mask',
  'symbol',
  'use',
  'image',
]);
const ignored = new Set(['style', 'metadata', 'title', 'desc']);
const digits = /[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[-+]?\d+)?/gi;
const id = /^[a-z_\d-]{1,128}$/i;
const paint = /^(?:#[a-f\d]{3,8}|[a-z]+|rgba?\([\d., %]+\))$/i;
const pathChars = /^[mvlzhcqstae\d.,+\-\s]*$/i;
const transforms = /^(?:(?:matrix|translate|scale|rotate|skewX|skewY)\([e\d.,+\-\s]+\)[,\s]*)+$/i;
const choice = /^[a-z\s-]{1,64}$/i;
const numberList = /^[e\d.,+\-\s]+$/i;
const presentation = {
  fill: (v: string) => paint.test(v),
  stroke: (v: string) => paint.test(v),
  'fill-rule': choice.test.bind(choice),
  'clip-rule': choice.test.bind(choice),
  'stroke-linejoin': choice.test.bind(choice),
  'stroke-linecap': choice.test.bind(choice),
  'text-anchor': choice.test.bind(choice),
  'dominant-baseline': choice.test.bind(choice),
  direction: choice.test.bind(choice),
  'font-family': (v: string) => /^[\w ,"'-]{1,256}$/.test(v),
  'font-style': choice.test.bind(choice),
  'font-weight': (v: string) => /^(?:[1-9]00|normal|bold|bolder|lighter)$/.test(v),
  'white-space': (v: string) => /^(?:pre|pre-wrap|normal)$/.test(v),
  'font-size': scalar,
  'stroke-width': scalar,
  'stroke-miterlimit': scalar,
  'stroke-dashoffset': scalar,
  'stroke-dasharray': (v: string) => v === 'none' || boundedNumbers(v, numberList),
  'stroke-opacity': scalar,
  'fill-opacity': scalar,
  opacity: scalar,
  display: (v: string) => /^(?:none|inline|block)$/.test(v),
  visibility: (v: string) => /^(?:visible|hidden|collapse)$/.test(v),
};
const lengths = new Set([
  'x',
  'y',
  'x1',
  'y1',
  'x2',
  'y2',
  'width',
  'height',
  'rx',
  'ry',
  'cx',
  'cy',
  'r',
  'dx',
  'dy',
]);

function scalar(value: string) {
  const n = /^(?:[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?)(?:px|%)?$/i;
  return value.length <= 32 && n.test(value) && Math.abs(parseFloat(value)) <= 100000;
}

function boundedNumbers(value: string, chars: RegExp) {
  if (value.length > 256000 || !chars.test(value)) return false;
  for (const match of value.matchAll(digits)) if (Math.abs(Number(match[0])) > 100000) return false;
  return true;
}

function fail(): never {
  throw new Error('SVG 格式无效或包含不支持的内容');
}

/** 投影为独立、仅含本地绘图语法的 SVG。永远不把原始节点写入页面。 */
export function sanitizeLocalSvg(source: string) {
  if (source.length > rawLimit || /<!\s*(?:DOCTYPE|ENTITY)\b|<\?(?!xml\s)/i.test(source)) fail();
  const parsed = new DOMParser().parseFromString(source, 'image/svg+xml');
  const root = parsed.documentElement;
  if (root.localName !== 'svg' || root.namespaceURI !== ns) fail();

  const explicitLength = (key: 'width' | 'height') => {
    const value = root.getAttribute(key);
    return value && /^\d+(?:\.\d+)?(?:px)?$/.test(value) ? parseFloat(value) : undefined;
  };
  const box = root
    .getAttribute('viewBox')
    ?.trim()
    .split(/[\s,]+/)
    .map(Number);
  if (box && (box.length !== 4 || box.some((n) => !Number.isFinite(n) || Math.abs(n) > 100000)))
    fail();
  const width = Math.ceil(explicitLength('width') ?? box?.[2] ?? 0);
  const height = Math.ceil(explicitLength('height') ?? box?.[3] ?? 0);
  if (width <= 0 || height <= 0 || Math.max(width, height) > 12000 || width * height > 24000000)
    fail();

  const output = document.implementation.createDocument(ns, 'svg', null);
  const definitions = new Map<string, string>();
  const used: { id: string; tag: string }[] = [];
  let nodes = 0;
  let textLength = 0;
  let pixels = 0;

  function copy(src: Element, dst: Element, depth: number, inDefs: boolean) {
    if (++nodes > 5000 || depth > 32 || src.namespaceURI !== ns) fail();
    const tag = src.localName;
    const addRef = (target: string, requiredTag: string) => {
      if (!id.test(target) || inDefs) fail();
      used.push({ id: target, tag: requiredTag });
    };
    for (const { name: qualifiedName, value, namespaceURI, localName } of Array.from(
      src.attributes,
    )) {
      const svgClip = namespaceURI === ns && localName === 'clip-path';
      const name = svgClip ? localName : qualifiedName;
      if (namespaceURI === xmlns || name === 'version' || name === 'class' || name === 'data-id')
        continue;
      if (namespaceURI === 'http://www.w3.org/XML/1998/namespace' && localName === 'space') {
        if (value !== 'preserve' && value !== 'default') fail();
        dst.setAttributeNS(namespaceURI, 'xml:space', value);
        continue;
      }
      if (localName === 'href' && (namespaceURI === null || namespaceURI === xlink)) {
        if (tag === 'image' && !dst.hasAttribute('href')) {
          const mime = /^data:(image\/[a-z]+);base64,/.exec(value)?.[1];
          pixels += validateRasterDataUrl(mime, value);
          if (pixels > 64000000) fail();
        } else if (tag === 'use' && value.startsWith('#') && !dst.hasAttribute('href')) {
          addRef(value.slice(1), 'symbol');
        } else {
          fail();
        }
        dst.setAttribute('href', value);
        continue;
      }
      if (namespaceURI !== null && !svgClip) fail();
      if (name === 'style') {
        // 不移植 CSS；仅保留已知、无 URL 的表现属性。
        for (const rule of value.split(';')) {
          const [property, propertyValue] = rule.split(':').map((v) => v.trim());
          if (Object.hasOwn(presentation, property)) {
            if (!presentation[property as keyof typeof presentation](propertyValue ?? '')) fail();
            dst.setAttribute(property, propertyValue);
          }
        }
        continue;
      }
      if (name === 'id') {
        if (!id.test(value) || definitions.has(value)) fail();
        definitions.set(value, tag);
      } else if (name === 'clip-path' || name === 'mask') {
        const match = /^url\(#([a-z_\d-]+)\)$/i.exec(value);
        if (!match) fail();
        addRef(match[1], name === 'mask' ? 'mask' : 'clipPath');
      } else if (name === 'filter') {
        // 不加载任意滤镜；仅接受并保留 Excalidraw 深色导出的内置颜色变换。
        if (
          value !== 'invert(93%) hue-rotate(180deg)' &&
          value !== 'invert(100%) hue-rotate(180deg) saturate(1.25)'
        )
          fail();
      } else if (name === 'd') {
        if (tag !== 'path' || !boundedNumbers(value, pathChars)) fail();
      } else if (name === 'points' || name === 'viewBox') {
        if (!boundedNumbers(value, numberList)) fail();
      } else if (name === 'transform') {
        if (value.length > 1024 || !boundedNumbers(value, transforms)) fail();
      } else if (
        name === 'preserveAspectRatio' ||
        name === 'maskUnits' ||
        name === 'clipPathUnits'
      ) {
        if (!choice.test(value)) fail();
      } else if (Object.hasOwn(presentation, name)) {
        if (!presentation[name as keyof typeof presentation](value)) fail();
      } else if (lengths.has(name)) {
        if (!scalar(value)) fail();
      } else {
        fail();
      }
      dst.setAttribute(name, value);
    }

    for (const child of Array.from(src.childNodes)) {
      if (child.nodeType === Node.COMMENT_NODE) continue;
      if (child.nodeType === Node.TEXT_NODE || child.nodeType === Node.CDATA_SECTION_NODE) {
        const content = child.textContent ?? '';
        if (tag !== 'text' && tag !== 'tspan') {
          if (!content.trim()) continue;
          fail();
        }
        textLength += content.length;
        if (textLength > 20000) fail();
        dst.append(output.createTextNode(content));
        continue;
      }
      if (child.nodeType !== Node.ELEMENT_NODE) fail();
      const element = child as Element;
      const name = element.localName;
      if (element.namespaceURI !== ns) fail();
      if (ignored.has(name)) continue;
      if (!supported.has(name) || name === 'svg') fail();
      if (name === 'use' && inDefs) fail();
      if (tag === 'symbol' && name !== 'image') fail();
      if (name === 'symbol' && !inDefs) fail();
      const result = output.createElementNS(ns, name);
      copy(
        element,
        result,
        depth + 1,
        inDefs || name === 'defs' || name === 'clipPath' || name === 'mask',
      );
      dst.append(result);
    }
  }
  copy(root, output.documentElement, 0, false);
  for (const ref of used) if (definitions.get(ref.id) !== ref.tag) fail();
  output.documentElement.setAttribute('width', String(width));
  output.documentElement.setAttribute('height', String(height));
  return { svg: new XMLSerializer().serializeToString(output), width, height };
}

/** 显式选择的 PNG/SVG（及已有光栅格式）统一转换为新的本地 PNG。 */
export async function normalizeLocalImage(file: File): Promise<File> {
  if (!file.size || file.size > rawLimit) throw new Error('图片过大');
  const extension = file.name.split('.').pop()?.toLowerCase();
  const fallback =
    extension === 'svg'
      ? 'image/svg+xml'
      : extension === 'jpg' || extension === 'jpeg'
        ? 'image/jpeg'
        : extension && ['png', 'gif', 'webp'].includes(extension)
          ? 'image/' + extension
          : '';
  const mime = !file.type || file.type === 'application/octet-stream' ? fallback : file.type;
  let source: Blob = file.slice(0, file.size, mime);
  if (mime === 'image/svg+xml') {
    const { svg } = sanitizeLocalSvg(await source.text());
    source = new Blob([svg], { type: mime });
  } else {
    await validateRasterBlob(source);
  }

  const url = URL.createObjectURL(source);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const { naturalWidth: width, naturalHeight: height } = image;
    if (!width || !height || Math.max(width, height) > 12000 || width * height > 24000000)
      throw new Error('图片尺寸无效或过大');
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('图片无法转换');
    ctx.drawImage(image, 0, 0);
    const png = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!png || png.size > pngLimit) throw new Error('图片过大');
    return new File([png], file.name.replace(/\.[^.]+$/, '') + '.png', { type: 'image/png' });
  } finally {
    URL.revokeObjectURL(url);
  }
}
