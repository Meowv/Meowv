import DOMPurify from 'dompurify';
import { neutralizeNegativeVerticalMargins } from './margin-normalize';
const BLOCKED_TAGS = [
  'script',
  'animate',
  'set',
  'animateTransform',
  'animateMotion',
  'foreignObject',
  'feImage',
  'iframe',
  'frame',
  'frameset',
  'object',
  'embed',
  'form',
  'input',
  'button',
  'textarea',
  'select',
  'video',
  'audio',
];

export function isSafeLocalResource(value: string): boolean {
  return (
    /^blob:/i.test(value) ||
    /^data:(?:image\/(?:avif|bmp|gif|jpe?g|png|webp)|font\/|application\/(?:font|vnd\.ms-fontobject|x-font-(?:opentype|ttf)))/i.test(
      value,
    )
  );
}

function sanitizeCss(css: string): string {
  if (/\\|image-set\s*\(|cross-fade\s*\(|@import/i.test(css)) return '';
  if (/<|:host|::slotted|::part/i.test(css)) return '';
  const cleaned = css
    .replace(/@import\s+[^;]+;?/gi, '')
    .replace(/local\(\s*(['"]?)[^)]+\1\s*\)\s*,?/gi, '')
    .replace(/url\(\s*(['"]?)([^)'"\s]+)\1\s*\)/gi, (_match, _quote, value: string) =>
      isSafeLocalResource(value) ? `url("${value}")` : 'none',
    )
    .replace(/expression\s*\([^)]*\)/gi, '');
  return /url\s*\(/i.test(cleaned.replace(/url\("(?:blob:|data:)[^"]*"\)/gi, '')) ? '' : cleaned;
}

/** 内联样式也要归零负外边距：它不走 CSSStyleRule，`scopeCss` 覆盖不到。 */
let inlineStyleProbe: HTMLDivElement | null = null;
function sanitizeInlineStyle(value: string): string {
  const safe = sanitizeCss(value);
  // 便宜的预筛，避免给每个 style 属性都建一遍 CSSStyleDeclaration。
  if (!/margin/i.test(safe) || !/-\s*[\d.]/.test(safe)) return safe;
  inlineStyleProbe ??= document.createElement('div');
  inlineStyleProbe.style.cssText = safe;
  neutralizeNegativeVerticalMargins(inlineStyleProbe.style);
  const result = inlineStyleProbe.style.cssText;
  inlineStyleProbe.style.cssText = '';
  return result;
}

function scopeSelector(selector: string): string {
  const root = '.books-publication-body';
  const scoped = selector
    .trim()
    .replace(/(^|[\s>+~,(])(?::root|html|body)(?=$|[\s>+~.#[:])/gi, `$1${root}`);
  return scoped.includes(root) ? scoped : `${root} ${scoped}`;
}

function serializeScopedRule(rule: CSSRule): string {
  if (rule instanceof CSSStyleRule) {
    if (/:host|::slotted|::part/i.test(rule.selectorText)) return '';
    neutralizeNegativeVerticalMargins(rule.style);
    const selectors = rule.selectorText.split(',').map(scopeSelector).join(', ');
    return `${selectors} { ${rule.style.cssText} }`;
  }
  if (rule instanceof CSSMediaRule || rule instanceof CSSSupportsRule) {
    const condition =
      rule instanceof CSSMediaRule
        ? `@media ${rule.conditionText}`
        : `@supports ${rule.conditionText}`;
    return `${condition} { ${[...rule.cssRules].map(serializeScopedRule).join('\n')} }`;
  }
  // 不回传未知分组规则，避免未审查的嵌套选择器和全局样式。
  return '';
}

function scopeCss(css: string): string {
  try {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(sanitizeCss(css));
    return [...sheet.cssRules].map(serializeScopedRule).join('\n');
  } catch {
    return '';
  }
}

export function sanitizeHtml(source: string): string {
  const safe = DOMPurify.sanitize(source, {
    WHOLE_DOCUMENT: true,
    FORBID_TAGS: BLOCKED_TAGS,
    FORBID_ATTR: ['srcdoc', 'srcset', 'background', 'ping'],
    // Foliate 会把书内图片、字体和部分样式改写为 blob URL；先保留属性，
    // 再由下面的本地资源白名单做最终筛选。
    ADD_URI_SAFE_ATTR: ['src', 'href', 'poster', 'xlink:href'],
  });
  const documentNode = new DOMParser().parseFromString(safe, 'text/html');
  documentNode.querySelectorAll('meta[http-equiv], link').forEach((node) => node.remove());
  const scopedStyles = [...documentNode.querySelectorAll('style')]
    .map((style) => scopeCss(style.textContent ?? ''))
    .filter(Boolean)
    .join('\n');
  documentNode.querySelectorAll('style').forEach((style) => style.remove());
  documentNode.querySelectorAll<HTMLElement>('*').forEach((element) => {
    for (const attribute of [...element.attributes]) {
      const name = attribute.name.toLowerCase();
      const value = attribute.value.trim();
      if (name.startsWith('on')) element.removeAttribute(attribute.name);
      if (name === 'src' || name === 'poster' || name === 'xlink:href') {
        if (!isSafeLocalResource(value) && !value.startsWith('#')) {
          element.removeAttribute(attribute.name);
        }
      }
      if (name === 'href') {
        const isSvgResource = element.localName === 'image' || element.localName === 'use';
        if (!value.startsWith('#') && !(isSvgResource && isSafeLocalResource(value))) {
          element.removeAttribute(attribute.name);
        }
      }
      if (name === 'style') element.setAttribute('style', sanitizeInlineStyle(value));
      else if (
        element.namespaceURI === 'http://www.w3.org/2000/svg' &&
        /url\s*\(|\\/i.test(value) &&
        !/^url\(#[\w-]+\)$/i.test(value)
      )
        element.removeAttribute(attribute.name);
    }
  });
  documentNode.querySelectorAll('img').forEach((image) => {
    if (!image.hasAttribute('src')) image.remove();
  });
  documentNode.querySelectorAll('image').forEach((image) => {
    if (!image.hasAttribute('href') && !image.hasAttribute('xlink:href')) image.remove();
  });
  const wrapper = documentNode.createElement('div');
  wrapper.className = ['books-publication-body', documentNode.body.className]
    .filter(Boolean)
    .join(' ');
  for (const attribute of ['dir', 'lang', 'style'] as const) {
    const value = documentNode.body.getAttribute(attribute);
    if (value) wrapper.setAttribute(attribute, attribute === 'style' ? sanitizeCss(value) : value);
  }
  wrapper.append(...documentNode.body.childNodes);
  return `${scopedStyles ? `<style>${scopedStyles}</style>` : ''}${wrapper.outerHTML}`;
}

export function attachChapter(host: HTMLElement, viewport: HTMLElement) {
  const shadow = host.attachShadow({ mode: 'open' });
  const style = document.createElement('style');
  style.textContent = ':host, * {transition:none !important;animation:none !important}';
  shadow.append(style, viewport);
}
