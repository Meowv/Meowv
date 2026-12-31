import { defaultT } from '@/i18n';
/** 清理 SVG 中的脚本、外部引用与事件属性后再交给浏览器解码。 */
export async function sanitizeSvgSource(blob: Blob): Promise<Blob> {
  if (typeof DOMParser === 'undefined' || typeof XMLSerializer === 'undefined') {
    throw new Error(defaultT('tools.browserCanTSafelyParseSvg'));
  }
  const doc = new DOMParser().parseFromString(await blob.text(), 'image/svg+xml');
  if (doc.querySelector('parsererror') || doc.documentElement.localName.toLowerCase() !== 'svg') {
    throw new TypeError(defaultT('tools.invalidSvg'));
  }
  const blocked = new Set([
    'script',
    'style',
    'foreignobject',
    'iframe',
    'object',
    'embed',
    'link',
    'audio',
    'video',
  ]);
  for (const el of Array.from(doc.querySelectorAll('*'))) {
    if (blocked.has(el.localName.toLowerCase())) {
      el.remove();
      continue;
    }
    for (const attr of Array.from(el.attributes)) {
      const name = attr.name.toLowerCase();
      const value = attr.value.trim();
      const remote =
        (name === 'href' || name === 'xlink:href' || name === 'src') &&
        value !== '' &&
        !value.startsWith('#') &&
        !value.startsWith('data:image/');
      const externalCss =
        /url\s*\(/i.test(value) &&
        !/url\s*\(\s*['"]?#/i.test(value) &&
        !/url\s*\(\s*['"]?data:image\//i.test(value);
      if (
        name.startsWith('on') ||
        name === 'xml:base' ||
        remote ||
        externalCss ||
        (name === 'style' && /@import/i.test(value))
      ) {
        el.removeAttribute(attr.name);
      }
    }
  }
  return new Blob([new XMLSerializer().serializeToString(doc.documentElement)], {
    type: 'image/svg+xml',
  });
}

export async function sanitizeSvgFile(file: File): Promise<File> {
  const blob = await sanitizeSvgSource(file);
  return new File([blob], file.name, {
    type: 'image/svg+xml',
    lastModified: file.lastModified,
  });
}

/** 生成自包含位图的矢量容器 SVG（用于导出 SVG）。 */
export function svgFromDataUrl(dataUrl: string, width: number, height: number) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><image width="100%" height="100%" href="${dataUrl}"/></svg>`;
}

/** 将 PNG 字节封装为单帧 ICO（Vista+ 与预览 App 均支持 PNG 帧 ICO）。 */
export function icoFromPng(png: Uint8Array, width: number, height: number): Uint8Array {
  if (png.length > 0xffffffff - 22) throw new Error(defaultT('tools.imageTooLargeToPackageAs'));
  const buffer = new ArrayBuffer(22 + png.length);
  const view = new DataView(buffer);
  view.setUint16(0, 0, true);
  view.setUint16(2, 1, true);
  view.setUint16(4, 1, true);
  const bytes = new Uint8Array(buffer);
  bytes[6] = width >= 256 ? 0 : width;
  bytes[7] = height >= 256 ? 0 : height;
  bytes[8] = 0;
  bytes[9] = 0;
  view.setUint16(10, 1, true);
  view.setUint16(12, 32, true);
  view.setUint32(14, png.length, true);
  view.setUint32(18, 22, true);
  bytes.set(png, 22);
  return bytes;
}
