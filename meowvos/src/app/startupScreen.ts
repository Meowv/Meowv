import { watchEffect } from 'vue';
import { defaultT } from '@/i18n';
import type { PrepareDesktopVisual } from '@/contracts/boot';
import {
  ANIMATION_TIMEOUT_MS,
  LAST_START_KEY,
  RECENT_START_MS,
  VISUAL_WAIT_MS,
} from './startup/config';
import { playStartup, type StartupMode } from './startup/spatialAwakening';

const PROGRESS = {
  entry: 20,
  account: 40,
  layout: 75,
  route: 90,
} as const;

const MASK = 'radial-gradient(circle, transparent, black)';

export type StartupMilestone = keyof typeof PROGRESS;

function startupMode(root: HTMLElement, reducedMotion: boolean): StartupMode {
  if (document.hidden || reducedMotion || typeof root.animate !== 'function') return 'none';
  if (
    !root.querySelector('[data-desktop-root]') ||
    (!window.CSS?.supports('mask-image', MASK) && !window.CSS?.supports('-webkit-mask-image', MASK))
  )
    return 'fade';
  const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  if (
    root.querySelector('[data-boot-performance]') ||
    (memory && memory <= 2) ||
    (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 2)
  )
    return 'fade';

  try {
    const previous = Number(localStorage.getItem(LAST_START_KEY));
    if (previous > 0 && Date.now() - previous < RECENT_START_MS) return 'quick';
  } catch {
    return 'quick';
  }
  const [navigation] = (performance.getEntriesByType?.('navigation') ??
    []) as PerformanceNavigationTiming[];
  return navigation && navigation.type !== 'navigate' ? 'quick' : 'full';
}

export function createStartupScreen(root: HTMLElement, screen: HTMLElement) {
  const progress = screen.querySelector<HTMLElement>('[role="progressbar"]')!;
  const overlays = document.getElementById('meowv-os-global-overlays');
  const lifetime = new AbortController();
  let current = 0;
  const pending = () => screen.dataset.state === 'loading' || screen.dataset.state === 'preparing';

  function blockStartupInput(event: Event): void {
    event.stopImmediatePropagation();
  }

  function abortPreparation(): void {
    lifetime.abort();
  }

  if (pending()) {
    const stopLabels = watchEffect(() => {
      screen.setAttribute('aria-label', defaultT('boot.starting'));
      progress.setAttribute('aria-label', defaultT('boot.progress'));
    });
    lifetime.signal.addEventListener('abort', stopLabels, { once: true });
    const options = { capture: true, signal: lifetime.signal };
    // inert covers the desktop and global overlays. Capture also protects window-level shortcuts.
    window.addEventListener('keydown', blockStartupInput, options);
    window.addEventListener('keyup', blockStartupInput, options);
    window.addEventListener('pointerdown', blockStartupInput, options);
    document.addEventListener('meowv:boot-failed', abortPreparation, { signal: lifetime.signal });
  }

  function update(value: number): void {
    if (!pending() || value <= current) return;
    current = value;
    progress.setAttribute('aria-valuenow', String(value));
    progress.style.setProperty('--meowv-boot-progress', String(value / 100));
  }

  async function finish(prepareVisual?: PrepareDesktopVisual): Promise<void> {
    if (screen.dataset.state !== 'loading') return;
    screen.dataset.state = 'preparing';
    if (prepareVisual) {
      try {
        await prepareVisual(VISUAL_WAIT_MS, lifetime.signal);
      } catch {
        // The wallpaper surface already has a background if visual preparation fails.
      }
    }
    if (!pending() || lifetime.signal.aborted) return;

    await new Promise<void>((resolve) => {
      const complete = () => {
        if (lifetime.signal.aborted) return;
        screen.dataset.state = 'completed';
        lifetime.abort();
        screen.remove();
        document.documentElement.removeAttribute('data-meowv-boot');
        root.removeAttribute('inert');
        overlays?.removeAttribute('inert');
        document.dispatchEvent(new Event('meowv:boot-completed'));
        resolve();
      };

      const previous = current;
      let startTransform: string | undefined;
      try {
        startTransform = getComputedStyle(progress.querySelector('span')!).transform;
      } catch {
        // A detached progress bar can still finish from the last reported milestone.
      }
      update(100);
      document.removeEventListener('meowv:boot-failed', abortPreparation);
      screen.dataset.state = 'revealing';
      document.dispatchEvent(new Event('meowv:boot-ready'));

      try {
        const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
        const mode = startupMode(root, motion.matches);
        try {
          localStorage.setItem(LAST_START_KEY, String(Date.now()));
        } catch {
          // Startup also works in browsers that block local storage.
        }
        if (mode === 'none') {
          complete();
          return;
        }
        const from =
          startTransform && startTransform !== 'none'
            ? startTransform
            : `scaleX(${previous / 100})`;
        const { signal } = lifetime;
        const timeout = window.setTimeout(complete, ANIMATION_TIMEOUT_MS);
        signal.addEventListener('abort', () => clearTimeout(timeout), { once: true });
        document.addEventListener(
          'visibilitychange',
          () => {
            if (document.hidden) complete();
          },
          { signal },
        );
        window.addEventListener('resize', complete, { signal });
        window.addEventListener('pagehide', complete, { signal });
        motion.addEventListener?.('change', complete, { signal });
        playStartup(root, screen, progress, from, mode, signal, complete);
      } catch {
        complete();
      }
    });
  }

  return {
    pending,
    report: (milestone: StartupMilestone) => update(PROGRESS[milestone]),
    finish,
    fail: () => {
      if (pending()) document.dispatchEvent(new Event('meowv:boot-failed'));
    },
  };
}
