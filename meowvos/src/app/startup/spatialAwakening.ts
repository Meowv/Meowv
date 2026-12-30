import { EASE_OUT, FADE_MS, FULL, QUICK, SLOW_FRAME_MS, SLOW_FRAME_RUN } from './config';
import { getRevealGeometry } from './geometry';

export type StartupMode = 'full' | 'quick' | 'fade' | 'none';

function measureItems(page: HTMLElement | null, geometry: ReturnType<typeof getRevealGeometry>) {
  const { originX, originY, radius, viewport } = geometry;
  return [...(page?.querySelectorAll<HTMLElement>('[data-boot-layer]') ?? [])].flatMap(
    (element) => {
      const rect = element.getBoundingClientRect();
      if (
        !rect.width ||
        !rect.height ||
        rect.right <= viewport.left ||
        rect.left >= viewport.right ||
        rect.bottom <= viewport.top ||
        rect.top >= viewport.bottom
      )
        return [];
      const distance = Math.hypot(
        rect.left + rect.width / 2 - originX,
        rect.top + rect.height / 2 - originY,
      );
      return [{ element, distance: Math.min(1, distance / Math.max(1, radius)) }];
    },
  );
}

const fadeIn: Keyframe[] = [{ opacity: 0 }, { opacity: 1 }];
const fadeOut: Keyframe[] = [{ opacity: 1 }, { opacity: 0 }];

export function playStartup(
  root: HTMLElement,
  screen: HTMLElement,
  progress: HTMLElement,
  progressFrom: string,
  mode: Exclude<StartupMode, 'none'>,
  signal: AbortSignal,
  complete: () => void,
): void {
  const fill = progress.querySelector('span')!;
  const logo = screen.querySelector<SVGElement>('.meowv-boot-mark')!;
  const curtain = screen.querySelector<HTMLElement>('.meowv-boot-curtain')!;
  const radial = mode !== 'fade';
  const full = mode === 'full';
  const timing = full ? FULL : QUICK;
  const geometry = radial
    ? getRevealGeometry(screen.getBoundingClientRect(), logo.getBoundingClientRect())
    : undefined;
  const items = geometry
    ? measureItems(root.querySelector('[data-page-drop]:not([inert])'), geometry)
    : [];
  const wallpaper = root.querySelector('[data-wallpaper-surface]');
  const dock = root.querySelector('[data-window-dock] [data-dock-tray]:not([inert])');
  const menu = root.querySelector('[data-system-menu-bar]');
  const pagination = root.querySelector('[data-boot-layer="pagination"]');
  const dynamic = wallpaper?.hasAttribute('data-boot-dynamic-wallpaper');
  const animations: Animation[] = [];
  const start = Number(document.timeline?.currentTime ?? performance.now());
  let frameId = 0;
  let curtainRevealed = false;
  let fading = false;

  signal.addEventListener(
    'abort',
    () => {
      cancelAnimationFrame(frameId);
      animations.forEach((animation) => animation.cancel());
    },
    { once: true },
  );

  function animate(
    element: Element | null,
    frames: Keyframe[],
    options: { delay: number; duration: number },
    easing = EASE_OUT,
  ) {
    if (!element) return undefined;
    const animation = element.animate(frames, { ...options, easing, fill: 'both' });
    animations.push(animation);
    void animation.finished.catch(() => {
      if (!signal.aborted) complete();
    });
    animation.startTime = start;
    return animation;
  }

  function fade(delay: number): void {
    fading = true;
    const animation = animate(screen, fadeOut, { delay, duration: FADE_MS })!;
    void animation.finished.then(complete, complete);
  }

  animate(fill, [{ transform: progressFrom }, { transform: 'scaleX(1)' }], timing.progress);
  if (!geometry) {
    fade(timing.progress.duration);
    return;
  }

  const { x, y, radius, feather } = geometry;
  screen.style.setProperty('--boot-x', `${x}px`);
  screen.style.setProperty('--boot-y', `${y}px`);
  screen.style.setProperty('--boot-feather', `${feather}px`);
  screen.style.setProperty('--boot-radius', `${-feather}px`);

  animate(progress, fadeOut, timing.progressOut);
  animate(
    logo,
    full
      ? [
          { opacity: 1, scale: '1', easing: EASE_OUT },
          { opacity: 1, scale: '0.92', offset: 140 / FULL.logo.duration, easing: 'ease-in' },
          { opacity: 0, scale: '1.12' },
        ]
      : fadeOut,
    timing.logo,
    full ? 'linear' : EASE_OUT,
  );

  const wallpaperScale = [{ scale: String(timing.wallpaper.scale) }, { scale: '1' }];
  const blurWallpaper = full && !dynamic && wallpaper;
  const wallpaperEffect = animate(
    wallpaper,
    blurWallpaper
      ? [
          { ...wallpaperScale[0], filter: `blur(${FULL.wallpaper.blur}px)` },
          { ...wallpaperScale[1], filter: 'blur(0px)' },
        ]
      : wallpaperScale,
    timing.wallpaper,
  )?.effect as KeyframeEffect | undefined;

  const itemEffects: KeyframeEffect[] = [];
  for (const { element, distance } of items) {
    const item = element.dataset.bootLayer === 'widget' ? FULL.widget : FULL.icon;
    if (full) {
      const animation = animate(
        element,
        [
          { opacity: 0, translate: `0 ${item.y}px`, scale: String(item.scale) },
          { opacity: 1, translate: '0 0', scale: '1' },
        ],
        { delay: item.delay + distance * item.stagger, duration: item.duration },
      );
      if (animation?.effect) itemEffects.push(animation.effect as KeyframeEffect);
    } else {
      animate(element, fadeIn, QUICK.items);
    }
  }
  animate(pagination, fadeIn, timing.pagination);
  // Dock 的横向滚动使用独立的 translate 属性。
  animate(
    dock,
    full
      ? [
          { opacity: 0, transform: `translateY(${FULL.dock.y}px)` },
          { opacity: 1, transform: 'translateY(0)' },
        ]
      : fadeIn,
    timing.dock,
  );
  animate(
    menu,
    full
      ? [
          { opacity: 0, translate: `0 ${FULL.menu.y}px` },
          { opacity: 1, translate: '0 0' },
        ]
      : fadeIn,
    timing.menu,
  );

  let glowEnabled = full;
  let previousFrame = start;
  let slowFrames = 0;
  const reduceEffects = [
    ...(full
      ? [
          () => {
            glowEnabled = false;
            screen.style.removeProperty('--boot-glow-opacity');
          },
        ]
      : []),
    ...(blurWallpaper ? [() => wallpaperEffect?.setKeyframes(wallpaperScale)] : []),
    ...(itemEffects.length
      ? [() => itemEffects.forEach((effect) => effect.setKeyframes(fadeIn))]
      : []),
    fade,
    complete,
  ];

  function frame(now: number) {
    if (signal.aborted) return;
    const elapsed = now - start;
    if (elapsed >= timing.end) {
      complete();
      return;
    }
    try {
      if (!curtainRevealed && elapsed >= timing.reveal.delay) {
        slowFrames = now - previousFrame > SLOW_FRAME_MS ? slowFrames + 1 : 0;
        if (slowFrames >= SLOW_FRAME_RUN) {
          slowFrames = 0;
          reduceEffects.shift()?.(elapsed);
        }
        if (!fading) {
          if (!screen.dataset.reveal) screen.dataset.reveal = 'radial';
          const progress = Math.min(1, (elapsed - timing.reveal.delay) / timing.reveal.duration);
          const eased = 1 - (1 - progress) ** 3;
          screen.style.setProperty('--boot-radius', `${-feather + (radius + feather) * eased}px`);
          if (glowEnabled) {
            const glow = (elapsed - FULL.glow.delay) / FULL.glow.duration;
            screen.style.setProperty(
              '--boot-glow-opacity',
              String(glow < 1 ? Math.sin(glow * Math.PI) * FULL.glow.opacity : 0),
            );
          }
          if (progress === 1) {
            curtainRevealed = true;
            curtain.style.visibility = 'hidden';
          }
        }
      }
    } catch {
      complete();
      return;
    }
    previousFrame = now;
    if (!signal.aborted) frameId = requestAnimationFrame(frame);
  }
  frameId = requestAnimationFrame(frame);
}
