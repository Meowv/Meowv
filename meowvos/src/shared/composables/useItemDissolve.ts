import { onBeforeUnmount, onMounted, type InjectionKey, type Ref } from 'vue';
import { DEFAULT_ACCENT_COLOR } from '@/shared/theme';

const DISSOLVE_MOTION = {
  durationMs: { icon: 560, tile: 680 },
  durationRangeMs: { min: 120, max: 1500 },
  maxStagger: 0.1,
  fadeStart: 0.18,
  finalScale: 0.35,
  fallPx: 11,
} as const;

interface DissolveOptions {
  durationMs?: number;
}
const ICON_PARTICLES = 52;
const TILE_PARTICLES = 72;
const MAX_BURSTS = 3;
const MAX_CANVAS_PIXELS = 125_000;
const SAMPLE_SIZE = 32;
const PADDING = 34;
const TILE_COLUMNS = 12;

interface Seed {
  x: number;
  y: number;
  color: string;
}

interface Particle extends Seed {
  vx: number;
  vy: number;
  size: number;
  delay: number;
}

interface Burst {
  context: CanvasRenderingContext2D;
  width: number;
  height: number;
  particles: Particle[];
  start?: number;
  duration: number;
}

function smoothstep(progress: number): number {
  return progress * progress * (3 - 2 * progress);
}

function sampleIcon(tile: HTMLElement, count: number): Seed[] {
  const image = tile.querySelector('img');
  if (!image?.complete || !image.naturalWidth || !image.naturalHeight) return [];

  try {
    const url = new URL(image.currentSrc || image.src, document.baseURI);
    if (url.origin !== location.origin && url.protocol !== 'data:') return [];

    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = SAMPLE_SIZE;
    const context = canvas.getContext('2d');
    if (!context) return [];

    const scale = SAMPLE_SIZE / Math.max(image.naturalWidth, image.naturalHeight);
    const width = image.naturalWidth * scale;
    const height = image.naturalHeight * scale;
    context.drawImage(image, (SAMPLE_SIZE - width) / 2, (SAMPLE_SIZE - height) / 2, width, height);
    const { data } = context.getImageData(0, 0, SAMPLE_SIZE, SAMPLE_SIZE);
    const pixels: number[] = [];
    for (let pixel = 0; pixel < SAMPLE_SIZE * SAMPLE_SIZE; pixel++) {
      if (data[pixel * 4 + 3]! >= 96) pixels.push(pixel);
    }
    const step = Math.max(1, pixels.length / count);
    return Array.from({ length: Math.min(pixels.length, count) }, (_, index) => {
      const pixel = pixels[Math.floor(index * step)]!;
      return {
        x: 0.5 + (((pixel % SAMPLE_SIZE) + 0.5) / SAMPLE_SIZE - 0.5) * 0.78,
        y: 0.5 + ((Math.floor(pixel / SAMPLE_SIZE) + 0.5) / SAMPLE_SIZE - 0.5) * 0.78,
        color: `rgb(${data[pixel * 4]} ${data[pixel * 4 + 1]} ${data[pixel * 4 + 2]})`,
      };
    });
  } catch {
    // 外链或不可采样的图片沿用字母磁贴配色。
    return [];
  }
}

function makeParticles(
  tile: HTMLElement,
  color: string,
  source: 'icon' | 'tile',
  compact: boolean,
): Particle[] {
  const count = (source === 'icon' ? ICON_PARTICLES : TILE_PARTICLES) / (compact ? 2 : 1);
  const sampled = source === 'icon' ? sampleIcon(tile, count) : [];
  const seeds =
    sampled.length > 0
      ? sampled
      : Array.from({ length: count }, (_, index) => {
          if (source === 'tile') {
            // 在整个磁贴上分布粒子，避免误用文件夹缩略图或组件内容中的首张图片。
            return {
              x: 0.06 + 0.88 * (((index % TILE_COLUMNS) + Math.random()) / TILE_COLUMNS),
              y:
                0.06 +
                0.88 *
                  ((Math.floor(index / TILE_COLUMNS) + Math.random()) / (count / TILE_COLUMNS)),
              color,
            };
          }
          const angle = index * 2.399963;
          const radius = 0.4 * Math.sqrt((index + 0.5) / count);
          return { x: 0.5 + Math.cos(angle) * radius, y: 0.5 + Math.sin(angle) * radius, color };
        });

  return seeds.map((seed) => ({
    ...seed,
    vx: (seed.x - 0.5) * 38 + (Math.random() - 0.5) * 15,
    vy: (seed.y - 0.5) * 30 + (Math.random() - 0.55) * 13,
    size: 1.25 + Math.random() * 2,
    delay: Math.random() * DISSOLVE_MOTION.maxStagger,
  }));
}

/** 删除已提交后，在磁贴原位播放一次。所有画布共用同一帧循环。 */
export const ITEM_DISSOLVE: InjectionKey<ReturnType<typeof useItemDissolve>> =
  Symbol('meowv-os-dissolve');

export function useItemDissolve(layer: Ref<HTMLElement | null>) {
  const bursts = new Map<string, Burst>();
  let frame: number | null = null;
  let generation = 0;
  let motion: MediaQueryList | undefined;

  function remove(id: string): void {
    bursts.get(id)?.context.canvas.remove();
    bursts.delete(id);
    if (bursts.size === 0 && frame !== null) {
      cancelAnimationFrame(frame);
      frame = null;
    }
  }

  function clear(prefix = ''): void {
    for (const id of bursts.keys()) if (id.startsWith(prefix)) remove(id);
  }

  function removeRestored(items: ReadonlyMap<string, unknown>, prefix = ''): void {
    for (const id of bursts.keys()) {
      if (id.startsWith(prefix) && items.has(id.slice(prefix.length))) remove(id);
    }
  }

  function paint(now: number): void {
    frame = null;
    for (const [id, burst] of bursts) {
      // 从第一次实际绘制计时，主线程忙时也不会跳过淡出的开头。
      burst.start ??= now;
      const progress = (now - burst.start) / burst.duration;
      if (progress >= 1) {
        remove(id);
        continue;
      }
      const { context, width, height, particles } = burst;
      context.clearRect(0, 0, width + PADDING * 2, height + PADDING * 2);
      for (const p of particles) {
        const elapsed = Math.max(0, (progress - p.delay) / (1 - p.delay));
        const distance = elapsed * (2 - elapsed);
        const fade = Math.max(
          0,
          (elapsed - DISSOLVE_MOTION.fadeStart) / (1 - DISSOLVE_MOTION.fadeStart),
        );
        const size = p.size * (1 - (1 - DISSOLVE_MOTION.finalScale) * smoothstep(elapsed));
        context.globalAlpha = 1 - smoothstep(fade);
        context.fillStyle = p.color;
        context.fillRect(
          PADDING + p.x * width + p.vx * distance,
          PADDING + p.y * height + p.vy * distance + DISSOLVE_MOTION.fallPx * elapsed ** 2,
          size,
          size,
        );
      }
    }
    if (bursts.size > 0) frame = requestAnimationFrame(paint);
  }

  function capture(
    tile: HTMLElement | null | undefined,
    color?: string,
    source: 'icon' | 'tile' = 'tile',
    options?: DissolveOptions,
  ) {
    const surface = layer.value;
    if (!tile || !surface || document.hidden || motion?.matches) return;
    const bounds = surface.getBoundingClientRect();
    const rect = tile.getBoundingClientRect();
    if (
      rect.width <= 0 ||
      rect.height <= 0 ||
      rect.right <= bounds.left ||
      rect.left >= bounds.right ||
      rect.bottom <= bounds.top ||
      rect.top >= bounds.bottom
    )
      return;
    const tone =
      color ||
      getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() ||
      DEFAULT_ACCENT_COLOR;
    const requestedDuration = options?.durationMs ?? DISSOLVE_MOTION.durationMs[source];
    const { min, max } = DISSOLVE_MOTION.durationRangeMs;
    return {
      bounds,
      rect,
      particles: makeParticles(
        tile,
        tone,
        source,
        bursts.size > 0 || navigator.hardwareConcurrency <= 2,
      ),
      generation,
      duration: Number.isFinite(requestedDuration)
        ? Math.max(min, Math.min(max, requestedDuration))
        : DISSOLVE_MOTION.durationMs[source],
    };
  }

  function playCaptured(id: string, snapshot: ReturnType<typeof capture>): void {
    const surface = layer.value;
    if (
      !snapshot ||
      !surface ||
      document.hidden ||
      motion?.matches ||
      snapshot.generation !== generation
    )
      return;
    const { bounds, rect, particles, duration } = snapshot;
    const canvas = document.createElement('canvas');
    const width = Math.ceil(rect.width + PADDING * 2);
    const height = Math.ceil(rect.height + PADDING * 2);
    const ratio = Math.min(
      1.5,
      window.devicePixelRatio || 1,
      Math.sqrt(MAX_CANVAS_PIXELS / (width * height)),
    );
    canvas.width = Math.ceil(width * ratio);
    canvas.height = Math.ceil(height * ratio);
    const context = canvas.getContext('2d');
    if (!context) return;
    context.scale(ratio, ratio);
    Object.assign(canvas.style, {
      position: 'absolute',
      left: `${rect.left - bounds.left - PADDING}px`,
      top: `${rect.top - bounds.top - PADDING}px`,
      width: `${width}px`,
      height: `${height}px`,
    });

    remove(id);
    const oldest = bursts.keys().next().value;
    if (bursts.size >= MAX_BURSTS && oldest !== undefined) remove(oldest);

    surface.append(canvas);
    bursts.set(id, { context, width: rect.width, height: rect.height, particles, duration });
    if (frame === null) frame = requestAnimationFrame(paint);
  }

  function play(
    id: string,
    tile: HTMLElement,
    color: string,
    source: 'icon' | 'tile' = 'icon',
    options?: DissolveOptions,
  ): void {
    playCaptured(id, capture(tile, color, source, options));
  }

  function invalidate(): void {
    generation++;
    clear();
  }

  function onVisibilityChange(): void {
    if (document.hidden) invalidate();
  }

  onMounted(() => {
    motion = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    motion?.addEventListener('change', invalidate);
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('resize', invalidate);
  });

  onBeforeUnmount(() => {
    motion?.removeEventListener('change', invalidate);
    document.removeEventListener('visibilitychange', onVisibilityChange);
    window.removeEventListener('resize', invalidate);
    invalidate();
  });

  return { capture, play, playCaptured, clear, removeRestored, remove };
}
