import { shallowRef, watchPostEffect, type Ref } from 'vue';

const svgNamespace = 'http://www.w3.org/2000/svg';
const glyphSelector = '[data-menu-glyph]';

function canFilterBackdrop() {
  // WebKit accepts the syntax but can discard the SVG backdrop filter at paint time.
  // https://bugs.webkit.org/show_bug.cgi?id=245510
  return (
    /\b(?:Chrome|HeadlessChrome|Chromium)\//.test(navigator.userAgent) &&
    globalThis.CSS?.supports?.('backdrop-filter', 'url("#menu-ink")')
  );
}

function fitText(element: Element, text: string, font: CSSStyleDeclaration, width: number) {
  if (element.scrollWidth <= element.clientWidth) return text;
  const context = document.createElement('canvas').getContext('2d');
  if (!context) return text;
  context.font = `${font.fontWeight} ${font.fontSize} ${font.fontFamily}`;
  const letters = Array.from(text);
  while (letters.length && context.measureText(letters.join('') + '…').width > width) letters.pop();
  return letters.join('') + '…';
}

function paintText(target: SVGElement, element: Element, width: number) {
  const font = getComputedStyle(element);
  const left = parseFloat(font.paddingLeft) || 0;
  const right = parseFloat(font.paddingRight) || 0;
  const label = document.createElementNS(svgNamespace, 'text');
  label.setAttribute('x', String(left));
  label.setAttribute('y', '50%');
  label.setAttribute('dominant-baseline', 'central');
  label.style.fontFamily = font.fontFamily;
  label.style.fontSize = font.fontSize;
  label.style.fontWeight = font.fontWeight;
  label.style.fontVariantNumeric = font.fontVariantNumeric;
  label.textContent = fitText(element, element.textContent ?? '', font, width - left - right);
  target.append(label);
}

function createMask(bar: HTMLElement) {
  const bounds = bar.getBoundingClientRect();
  if (!bounds.width || !bounds.height) return;
  const mask = document.createElementNS(svgNamespace, 'svg');
  mask.setAttribute('width', String(bounds.width));
  mask.setAttribute('height', String(bounds.height));
  const layers: string[] = [];

  for (const element of bar.querySelectorAll(glyphSelector)) {
    const { left, top, width, height } = element.getBoundingClientRect();
    if (!width || !height) continue;
    const x = left - bounds.left;
    const y = top - bounds.top;
    const asset = element.getAttribute('data-menu-glyph-source');
    if (asset) {
      layers.push(`url("${asset}") ${x}px ${y}px / ${width}px ${height}px no-repeat`);
      continue;
    }
    const icon = element instanceof SVGSVGElement;
    const glyph = icon
      ? (element.cloneNode(true) as SVGSVGElement)
      : document.createElementNS(svgNamespace, 'svg');
    glyph.setAttribute('x', String(x));
    glyph.setAttribute('y', String(y));
    glyph.setAttribute('width', String(width));
    glyph.setAttribute('height', String(height));
    if (!icon) paintText(glyph, element, width);
    mask.append(glyph);
  }

  const image = encodeURIComponent(new XMLSerializer().serializeToString(mask));
  layers.unshift(`url("data:image/svg+xml,${image}") left top / 100% 100% no-repeat`);
  return {
    mask: layers.join(', '),
    width: bounds.width,
    height: bounds.height,
    sampleOffset: Math.round(bounds.width / 2 - Math.min(120, bounds.width / 4)),
    sampleX: Math.floor(bounds.width / 2),
    sampleY: Math.floor(bounds.height / 2),
  };
}

export function useMenuBarMask(bar: Ref<HTMLElement | undefined>, adaptive: () => boolean) {
  const result = shallowRef<ReturnType<typeof createMask>>();
  watchPostEffect((onCleanup) => {
    const element = bar.value;
    if (!element || !adaptive() || !canFilterBackdrop()) {
      result.value = undefined;
      return;
    }
    let frame = 0;
    function measure() {
      frame = 0;
      const next = createMask(element!);
      if (
        next?.mask !== result.value?.mask ||
        next?.width !== result.value?.width ||
        next?.height !== result.value?.height
      )
        result.value = next;
    }
    function schedule() {
      if (!frame) frame = requestAnimationFrame(measure);
    }
    measure();

    const observer =
      typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(schedule);
    function observeGlyphs() {
      observer?.observe(element!);
      for (const glyph of element!.querySelectorAll(glyphSelector)) observer?.observe(glyph);
    }
    observeGlyphs();
    // Text, the network icon and the battery level can change without resizing the bar.
    const mutations = new MutationObserver(() => {
      observeGlyphs();
      schedule();
    });
    mutations.observe(element, {
      childList: true,
      characterData: true,
      attributes: true,
      subtree: true,
    });
    window.addEventListener('resize', schedule);
    onCleanup(() => {
      cancelAnimationFrame(frame);
      observer?.disconnect();
      mutations.disconnect();
      window.removeEventListener('resize', schedule);
    });
  });
  return result;
}
