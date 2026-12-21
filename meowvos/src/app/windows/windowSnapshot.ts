const MAX_NODES = 360;
const MAX_PIXELS = 1_600_000;
const MAX_SIDE = 2_048;
const MAX_IMAGE_BYTES = 1_000_000;
const DECODE_BUDGET = 140;

// Copy resolved styles while the window is laid out. The SVG image has no access
// to the page's stylesheets, media queries or inherited custom properties.
const properties = `
  display position inset box-sizing width height min-width max-width min-height max-height
  margin padding border-top border-right border-bottom border-left border-radius background
  box-shadow outline outline-offset opacity visibility overflow overflow-wrap
  overflow-x overflow-y scrollbar-width scrollbar-color aspect-ratio color-scheme color accent-color
  font font-family font-size font-weight font-stretch font-style font-kerning font-feature-settings font-variant-numeric line-height letter-spacing word-spacing
  white-space text-align text-decoration text-transform text-overflow text-indent text-shadow
  direction writing-mode vertical-align tab-size -webkit-line-clamp -webkit-box-orient
  flex flex-flow align-items align-self align-content justify-content justify-items justify-self
  place-content place-items place-self order gap grid grid-template-columns grid-template-rows grid-template-areas grid-area grid-auto-flow grid-auto-rows grid-auto-columns
  z-index isolation contain content-visibility transform translate rotate scale transform-origin
  object-fit object-position filter clip-path mask-image mask-size mask-position mask-repeat
  appearance list-style fill fill-opacity fill-rule stroke stroke-opacity stroke-width stroke-dasharray
  stroke-dashoffset stroke-linecap stroke-linejoin vector-effect paint-order stop-color stop-opacity
`
  .trim()
  .split(/\s+/);
const unsupported =
  'iframe, canvas, video, object, embed, math, foreignObject, input[type=file], dialog[open]';
const serializer = new XMLSerializer();

type ExternalShadow = { offsetX: number; offsetY: number; blur: number; color: string };
export type WindowSnapshot = {
  texture: HTMLCanvasElement;
  coverage: number;
  shadow?: ExternalShadow;
};

function shadows(value: string) {
  return value.split(/,(?![^()]*\))/).map((part) => part.trim());
}

function externalShadow(parts: string[]): ExternalShadow | undefined {
  const part = parts.find((value) => value !== 'none' && !value.includes('inset'));
  const color = part?.match(/(?:rgba?|color)\([^)]*\)/)?.[0];
  if (!color || !part) return undefined;
  const [offsetX = 0, offsetY = 0, blur = 0] = part
    .replace(color, '')
    .trim()
    .split(/\s+/)
    .map(Number.parseFloat);
  return { offsetX, offsetY, blur: blur / 2, color };
}

function visualStyles(style: CSSStyleDeclaration, keys = properties): string {
  return keys
    .map((key) => {
      const value = style.getPropertyValue(key);
      if (value.includes('url(')) {
        for (const [, url] of value.matchAll(/url\(\s*['"]?([^'"\s)]+)/gi)) {
          if (!url?.startsWith('#') && !url?.startsWith('data:'))
            throw new Error('External CSS image');
        }
      }
      return value ? `${key}:${value};` : '';
    })
    .join('');
}

function imageFor(
  source: HTMLImageElement,
  target: HTMLImageElement,
  scratch: HTMLCanvasElement,
): number {
  if (!source.complete || !source.naturalWidth) throw new Error('Image is not ready');
  const factor = Math.min(1, 640 / Math.max(source.naturalWidth, source.naturalHeight));
  scratch.width = Math.max(1, Math.round(source.naturalWidth * factor));
  scratch.height = Math.max(1, Math.round(source.naturalHeight * factor));
  const context = scratch.getContext('2d')!;
  context.drawImage(source, 0, 0, scratch.width, scratch.height);
  const data = scratch.toDataURL('image/webp', 0.9);
  target.removeAttribute('srcset');
  target.removeAttribute('sizes');
  target.src = data;
  return data.length;
}

function decodeSnapshot(
  markup: string,
  signal: AbortSignal,
): Promise<HTMLImageElement | undefined> {
  if (signal.aborted) return Promise.resolve(undefined);
  // Chromium taints canvases drawn from Blob URLs containing foreignObject.
  const url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(markup)}`;
  const image = new Image();
  return new Promise((resolve) => {
    function finish(result?: HTMLImageElement) {
      clearTimeout(timer);
      signal.removeEventListener('abort', abort);
      image.onload = image.onerror = null;
      if (!result) image.removeAttribute('src');
      resolve(result);
    }
    function abort() {
      finish();
    }
    const timer = setTimeout(abort, DECODE_BUDGET);
    signal.addEventListener('abort', abort, { once: true });
    image.onload = () => finish(image);
    image.onerror = abort;
    image.src = url;
  });
}

export async function captureWindow(
  element: HTMLElement,
  rect: Pick<DOMRect, 'width' | 'height'>,
  signal: AbortSignal,
  separateLayer?: HTMLElement,
): Promise<WindowSnapshot | undefined> {
  if (element.querySelector(unsupported)) return undefined;
  const nodes = [element, ...element.querySelectorAll<HTMLElement | SVGElement>('*')];
  if (nodes.length > MAX_NODES || nodes.some((node) => node.scrollLeft || node.scrollTop))
    return undefined;
  const { width, height } = rect;
  const resolution = Math.min(
    window.devicePixelRatio || 1,
    2,
    MAX_SIDE / width,
    MAX_SIDE / height,
    Math.sqrt(MAX_PIXELS / (width * height)),
  );
  if (resolution < 0.45) return undefined;

  try {
    const copy = element.cloneNode(true) as HTMLElement;
    const copies = [copy, ...copy.querySelectorAll<HTMLElement | SVGElement>('*')];
    const canvas = document.createElement('canvas');
    const scratch = document.createElement('canvas');
    const pseudoStyles: string[] = [];
    let imageBytes = 0;
    let frameShadows: string[] = [];
    for (const [index, source] of nodes.entries()) {
      const target = copies[index]!;
      if (source.matches('script, style, link, picture source')) {
        target.remove();
        continue;
      }
      for (const attribute of [...target.attributes]) {
        if (/^on|^(?:autofocus|action|formaction)$/i.test(attribute.name))
          target.removeAttribute(attribute.name);
        if (/(?:^|:)href$/.test(attribute.name) && !attribute.value.startsWith('#'))
          target.removeAttribute(attribute.name);
      }
      if (
        source.matches('svg image, svg use') &&
        ![source.getAttribute('href'), source.getAttribute('xlink:href')].some((href) =>
          href?.startsWith('#'),
        )
      )
        return undefined;
      const style = getComputedStyle(source);
      target.style.cssText = visualStyles(style);
      // 保留标题栏占位，三色灯由独立图层绘制，不参与网格变形。
      if (source === separateLayer) target.style.opacity = '0';
      if (index === 0) frameShadows = shadows(style.boxShadow);
      for (const pseudo of ['::before', '::after']) {
        const computed = getComputedStyle(source, pseudo);
        const content = computed.content;
        if (!content || content === 'none' || content === 'normal') continue;
        target.setAttribute('data-snapshot-node', String(index));
        pseudoStyles.push(
          `[data-snapshot-node="${index}"]${pseudo}{${visualStyles(computed, ['content', ...properties])}}`,
        );
      }
      if (source instanceof HTMLImageElement) {
        imageBytes += imageFor(source, target as HTMLImageElement, scratch);
        if (imageBytes > MAX_IMAGE_BYTES) return undefined;
      } else if (source instanceof HTMLInputElement) {
        target.setAttribute('value', source.value);
        target.toggleAttribute('checked', source.checked);
        const trackFill = style.getPropertyValue('--range-progress');
        const trackSize = style.getPropertyValue('--settings-range-height');
        if (source.type === 'range' && trackFill && trackSize) {
          const accent = style.accentColor;
          const track = style.getPropertyValue('--meowv-os-range-track');
          target.style.backgroundImage = `linear-gradient(to right, ${accent} ${trackFill}, ${track} ${trackFill})`;
          target.style.backgroundSize = `100% ${trackSize}`;
          target.style.backgroundPosition = 'center';
          target.style.backgroundRepeat = 'no-repeat';
        }
      } else if (source instanceof HTMLTextAreaElement) {
        target.textContent = source.value;
      } else if (source instanceof HTMLOptionElement) {
        target.toggleAttribute('selected', source.selected);
      }
    }
    Object.assign(copy.style, {
      position: 'absolute',
      inset: '0 auto auto 0',
      width: `${width}px`,
      height: `${height}px`,
      minWidth: '0',
      minHeight: '0',
      maxWidth: 'none',
      maxHeight: 'none',
      margin: '0',
      zIndex: 'auto',
      transform: 'none',
      translate: 'none',
      scale: 'none',
      opacity: '1',
      boxShadow: frameShadows.filter((value) => value.includes('inset')).join(',') || 'none',
    });
    const scene = document.createElement('div');
    scene.append(copy);
    if (pseudoStyles.length) {
      const style = document.createElement('style');
      style.textContent = pseudoStyles.join('\n');
      scene.prepend(style);
    }
    canvas.width = Math.max(1, Math.round(width * resolution));
    canvas.height = Math.max(1, Math.round(height * resolution));
    const image = await decodeSnapshot(
      `<svg xmlns="http://www.w3.org/2000/svg" width="${canvas.width}" height="${canvas.height}" viewBox="0 0 ${width} ${height}" preserveAspectRatio="none">` +
        `<foreignObject width="${width}" height="${height}">${serializer.serializeToString(scene)}</foreignObject></svg>`,
      signal,
    );
    if (!image || signal.aborted) return undefined;
    const context = canvas.getContext('2d');
    if (!context) return undefined;
    context.drawImage(image, 0, 0);
    // Some browsers load the SVG successfully but do not rasterize foreignObject
    // to an origin-clean canvas. Treat that like any other failed capture.
    scratch.width = scratch.height = 8;
    const check = scratch.getContext('2d');
    if (!check) return undefined;
    check.drawImage(canvas, 0, 0, 8, 8);
    const pixels = check.getImageData(0, 0, 8, 8).data;
    const alpha: number[] = [];
    for (let channel = 3; channel < pixels.length; channel += 4) {
      if (pixels[channel]! > 8) alpha.push(pixels[channel]!);
    }
    if (!alpha.length) return undefined;
    alpha.sort((first, second) => first - second);
    const coverage = Math.min(0.98, alpha[Math.floor(alpha.length / 2)]! / 255);
    return { texture: canvas, coverage, shadow: externalShadow(frameShadows) };
  } catch {
    return undefined;
  }
}
