import { defaultT } from '@/i18n';
import DOMPurify from 'dompurify';
import type { MermaidConfig } from 'mermaid';
import { sanitizeMermaidSvg } from './security';
import { enqueueMermaidTask } from './scheduler';

function sanitizeRenderedMermaidSvg(svg: string): string {
  return DOMPurify.sanitize(svg, {
    ALLOW_DATA_ATTR: true,
    ADD_TAGS: ['style'],
    FORBID_TAGS: ['script', 'foreignObject', 'image', 'iframe'],
    USE_PROFILES: { svg: true, svgFilters: true },
  });
}

// 部分图在布局完成前计算 viewBox。按清洗后的图形边界修正裁切，保留其他图的原始留白。
function fitDiagram(svg: SVGSVGElement) {
  if (typeof svg.getBBox !== 'function') return;
  const box = svg.viewBox.baseVal;
  // 甘特图的今日线可能在项目时间轴之外，不应把整个图拉宽。
  const today = svg.querySelector<SVGLineElement>('line.today');
  if (today && box.width > 0) {
    const x = today.x1.baseVal.value;
    if (x < box.x || x > box.x + box.width) today.remove();
  }
  // 改变 viewBox 后，百分比坐标会跟着变化。将维恩图标题固定在原来的中心。
  const title = svg.querySelector('text.venn-title[x="50%"]');
  if (title && box.width > 0) title.setAttribute('x', String(box.x + box.width / 2));
  const { x, y, width, height } = svg.getBBox();
  if (![x, y, width, height].every(Number.isFinite) || width <= 0 || height <= 0) return;

  if (
    !svg.classList.contains('flowchart') &&
    x >= box.x &&
    y >= box.y &&
    x + width <= box.x + box.width &&
    y + height <= box.y + box.height
  )
    return;
  const pad = 8;
  svg.setAttribute('viewBox', [x - pad, y - pad, width + 2 * pad, height + 2 * pad].join(' '));
  svg.setAttribute('width', String(width + 2 * pad));
  svg.removeAttribute('height');
  svg.style.maxWidth = '100%';
}

let sequence = 0;
export function checkDiagram(code: string) {
  if (code.length > 200000 || code.split('\n').length > 5000)
    throw new Error(defaultT('mermaid.sizeError'));
  if (
    /%%\s*\{|^\s*---\s*$|(?:https?|data|javascript|file|blob)\s*:\/\/|\b(?:click|href|image|img|icon)\s*[:\s]|<\/?[a-z][^>]*>|@import|url\s*\(|image-set\s*\(|\\[0-9a-f]{2,6}|!\[.*?\]\(/im.test(
      code.replace(/<<interface>>/gi, ''),
    )
  )
    throw new Error(defaultT('mermaid.unsafeCode'));
}
export function renderDiagram(code: string, config: MermaidConfig = {}, parseOnly = false) {
  return enqueueMermaidTask(async () => {
    checkDiagram(code);
    const { default: mermaid } = await import('mermaid');
    mermaid.initialize({
      ...config,
      securityLevel: 'strict',
      htmlLabels: false,
      startOnLoad: false,
      suppressErrorRendering: true,
      maxTextSize: 200000,
      maxEdges: 1000,
    });
    if (parseOnly) {
      await mermaid.parse(code);
      return '';
    }
    const id = 'meowv-diagram-' + ++sequence;
    const mount = document.createElement('div');
    mount.inert = true;
    mount.setAttribute('data-mermaid-measure', '');
    mount.style.cssText = 'position:fixed;inset:0 0 auto;visibility:hidden;pointer-events:none';
    const style = document.createElement('style');
    style.textContent =
      '[data-mermaid-measure] * {transition:none !important;animation:none !important}';
    const container = document.createElement('div');
    mount.append(style, container);
    document.body.append(mount);
    try {
      const result = await mermaid.render(id, code, container);
      const markup = sanitizeMermaidSvg(sanitizeRenderedMermaidSvg(result.svg));
      const template = document.createElement('template');
      template.innerHTML = markup;
      const svg = template.content.querySelector('svg');
      if (!svg) throw new Error(defaultT('mermaid.noSvg'));
      container.replaceChildren(svg);
      fitDiagram(svg);
      return svg.outerHTML;
    } finally {
      mount.remove();
    }
  });
}
