import type { ImageHeader } from '../raster';

const unitScale: Record<string, number> = {
  '': 1,
  px: 1,
  in: 96,
  cm: 96 / 2.54,
  mm: 96 / 25.4,
  pt: 96 / 72,
  pc: 16,
};

function absolute(value: string | undefined) {
  const match = /^\s*((?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?)\s*(px|in|cm|mm|pt|pc)?\s*$/i.exec(
    value ?? '',
  );
  if (!match) return;
  const size = Number(match[1]) * unitScale[(match[2] ?? '').toLowerCase()];
  return Number.isFinite(size) && size > 0 ? size : undefined;
}

// 只读根元素的尺寸声明，不解析 DTD、实体或子树，也不做任何渲染。
export function svgHeader(data: Uint8Array): ImageHeader | undefined {
  const text = new TextDecoder().decode(data).replace(/^\uFEFF/, '');
  let i = 0;
  for (;;) {
    while (i < text.length && /\s/.test(text[i]!)) i++;
    if (text.startsWith('<!--', i)) {
      const end = text.indexOf('-->', i + 4);
      if (end < 0) return;
      i = end + 3;
    } else if (text.startsWith('<?', i)) {
      const end = text.indexOf('?>', i + 2);
      if (end < 0) return;
      i = end + 2;
    } else if (text.slice(i, i + 9).toUpperCase() === '<!DOCTYPE') {
      let depth = 0;
      let quote = '';
      let j = i + 9;
      for (; j < text.length; j++) {
        const c = text[j]!;
        if (quote) {
          if (c === quote) quote = '';
        } else if (c === '"' || c === "'") quote = c;
        else if (c === '[') depth++;
        else if (c === ']' && depth) depth--;
        else if (c === '>' && !depth) break;
      }
      if (j >= text.length) return;
      i = j + 1;
    } else break;
  }
  if (text.slice(i, i + 4).toLowerCase() !== '<svg' || !/^[\s/>]/.test(text[i + 4] ?? '')) return;
  let quote = '';
  let end = -1;
  for (let j = i + 4; j < text.length; j++) {
    const c = text[j]!;
    if (quote) {
      if (c === quote) quote = '';
    } else if (c === '"' || c === "'") quote = c;
    else if (c === '>') {
      end = j;
      break;
    }
  }
  if (end < 0) return;
  const attributes = new Map<string, string>();
  for (const match of text.slice(i + 4, end).matchAll(/([^\s=/>]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g))
    if (!attributes.has(match[1]!.toLowerCase()))
      attributes.set(match[1]!.toLowerCase(), match[2] ?? match[3] ?? '');
  const viewBox = (attributes.get('viewbox') ?? '')
    .trim()
    .split(/[\s,]+/)
    .map(Number);
  const box =
    viewBox.length === 4 && viewBox.every(Number.isFinite) && viewBox[2]! > 0 && viewBox[3]! > 0
      ? viewBox
      : undefined;
  let width = absolute(attributes.get('width'));
  let height = absolute(attributes.get('height'));
  if (width && height) {
    // 两个尺寸都已声明。
  } else if (width) height = box ? (width * box[3]!) / box[2]! : 150;
  else if (height) width = box ? (height * box[2]!) / box[3]! : 300;
  else if (box) {
    width = box[2];
    height = box[3];
  } else {
    width = 300;
    height = 150;
  }
  return {
    width: Math.max(1, Math.round(width)),
    height: Math.max(1, Math.round(height)),
    animated: false,
  };
}
