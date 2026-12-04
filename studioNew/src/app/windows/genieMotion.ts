import { motionPresets } from './motionPresets';

const BAND_COUNT = 12;
const MAX_SNAPSHOT_NODES = 220;
const MAX_SNAPSHOT_AREA = 960_000;

type Box = Pick<DOMRect, 'x' | 'y' | 'width' | 'height'>;
type Direction = 1 | -1;

function ease(value: number): number {
  const t = Math.max(0, Math.min(1, value));
  return t * t * (3 - 2 * t);
}

export function genieSection(from: Box, to: Box, progress: number, position: number) {
  // Tighten the bottom first, then pull each section of the window through the neck.
  const bend = ease((progress - (1 - position) * 0.26) / (0.77 - (1 - position) * 0.26));
  const travel = ease((progress - (1 - position) * 0.22) / (1 - (1 - position) * 0.22));
  return {
    x: from.x + (to.x - from.x) * bend,
    y: from.y + position * from.height +
      (to.y + position * to.height - from.y - position * from.height) * travel,
    width: from.width + (to.width - from.width) * bend,
  };
}

function snapshot(element: HTMLElement, rect: Box): HTMLElement | undefined {
  if (rect.width * rect.height > MAX_SNAPSHOT_AREA || element.querySelector('iframe, canvas, video, object, embed')) return;
  const nodes = Array.from(element.querySelectorAll<HTMLElement>('*'));
  if (nodes.length > MAX_SNAPSHOT_NODES) return;
  const copy = element.cloneNode(true) as HTMLElement;
  copy.inert = true;
  copy.removeAttribute('id');
  copy.removeAttribute('data-window-id');
  copy.removeAttribute('data-window-frame');
  copy.classList.remove('animate-scaleIn', 'stage-window-arranged');
  copy.setAttribute('aria-hidden', 'true');
  Object.assign(copy.style, {
    position: 'absolute', left: '0', top: '0', zIndex: 'auto',
    width: `${rect.width}px`, height: `${rect.height}px`, maxHeight: 'none', opacity: '1',
    transform: 'none', translate: 'none', scale: 'none', display: 'flex', animation: 'none',
    backdropFilter: 'none', webkitBackdropFilter: 'none', boxShadow: 'none',
  });
  const copies = copy.querySelectorAll<HTMLElement>('*');
  nodes.forEach((source, index) => {
    const target = copies[index]!;
    target.removeAttribute('id');
    if (target.matches('input, select, textarea')) {
      target.removeAttribute('name');
      if (!target.matches('input[type=file]')) (target as HTMLInputElement).value = (source as HTMLInputElement).value;
    }
    if (target.matches('[class*="backdrop-blur"], .studio-glass-surface')) {
      target.style.backdropFilter = 'none';
      target.style.setProperty('-webkit-backdrop-filter', 'none');
    }
  });
  return copy;
}

export function animateGenie(
  host: HTMLElement, element: HTMLElement, from: Box, to: Box, restoring: boolean, onFinish: () => void,
): { reverse: () => void; cancel: () => void } | undefined {
  const template = snapshot(element, from);
  if (!template) return;
  const layer = document.createElement('div');
  layer.className = 'studio-genie-motion';
  layer.inert = true;
  layer.setAttribute('aria-hidden', 'true');
  Object.assign(layer.style, {
    position: 'fixed', left: `${from.x}px`, top: `${from.y}px`,
    width: `${from.width}px`, height: `${from.height}px`,
    zIndex: '215', pointerEvents: 'none',
  });

  const bandHeight = from.height / BAND_COUNT;
  const scrolls = Array.from(element.querySelectorAll<HTMLElement>('*'))
    .flatMap((node, index) => node.scrollTop || node.scrollLeft ? [{ index, x: node.scrollLeft, y: node.scrollTop }] : []);
  const bands = Array.from({ length: BAND_COUNT }, (_, index) => {
    const band = document.createElement('div');
    const copy = template.cloneNode(true) as HTMLElement;
    copy.style.top = `-${index * bandHeight}px`;
    Object.assign(band.style, {
      position: 'absolute', left: '0', top: `${index * bandHeight}px`,
      width: '100%', height: `${bandHeight + (index < BAND_COUNT - 1 ? 0.5 : 0)}px`, overflow: 'hidden',
      transformOrigin: 'top left', willChange: 'transform',
    });
    band.append(copy);
    layer.append(band);
    return { band, copy };
  });
  host.append(layer);
  if (scrolls.length) {
    for (const { copy } of bands) {
      const descendants = copy.querySelectorAll<HTMLElement>('*');
      for (const { index, x, y } of scrolls) {
        descendants[index]!.scrollLeft = x;
        descendants[index]!.scrollTop = y;
      }
    }
  }

  element.setAttribute('data-genie-source', '');
  let progress = restoring ? 1 : 0;
  let direction: Direction = restoring ? -1 : 1;
  let frame = 0;
  let lastTime = performance.now();

  function paint(): void {
    bands.forEach(({ band }, index) => {
      const position = index / BAND_COUNT;
      const top = genieSection(from, to, progress, position);
      const bottom = genieSection(from, to, progress, (index + 1) / BAND_COUNT);
      const x = (top.x + bottom.x) / 2 - from.x;
      const y = top.y - from.y - index * bandHeight;
      const sx = (top.width + bottom.width) / (2 * from.width);
      const sy = Math.max(0.01, (bottom.y - top.y) / bandHeight);
      band.style.transform = `translate3d(${x}px,${y}px,0) scale(${sx},${sy})`;
    });
    layer.style.opacity = String(1 - 0.92 * ease((progress - 0.88) / 0.12));
  }

  function draw(time: number): void {
    progress = Math.max(0, Math.min(1, progress + direction * (time - lastTime) / motionPresets.window.genie));
    lastTime = time;
    paint();
    if (progress === (direction === 1 ? 1 : 0)) onFinish();
    else frame = requestAnimationFrame(draw);
  }

  paint();
  frame = requestAnimationFrame(draw);
  return {
    reverse() { direction = direction === 1 ? -1 : 1; },
    cancel() {
      cancelAnimationFrame(frame);
      element.removeAttribute('data-genie-source');
      layer.remove();
    },
  };
}
