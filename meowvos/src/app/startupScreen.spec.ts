import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import entryHtml from '../../index.html?raw';
import { LAST_START_KEY } from './startup/config';
import { createStartupScreen } from './startupScreen';

const reload = vi.fn();

function loadEntry() {
  const entry = new DOMParser().parseFromString(entryHtml, 'text/html');
  document.documentElement.setAttribute('data-meowv-boot', '');
  document.body.innerHTML = entry.body.innerHTML;
  const fallback = entry.querySelector('head script:not([src])')!;
  new Function(fallback.textContent!)();
  const screen = document.getElementById('meowv-boot')!;
  const root = document.getElementById('app')!;
  const progress = screen.querySelector('[role="progressbar"]')!;
  return { root, screen, progress, startup: createStartupScreen(root, screen) };
}

const originalAnimate = Object.getOwnPropertyDescriptor(Element.prototype, 'animate');

function enableAnimations() {
  const cancel = vi.fn();
  const animate = vi.fn(function (
    this: Element,
    _frames: Keyframe[],
    _options: KeyframeAnimationOptions,
  ) {
    return { cancel, effect: { setKeyframes: vi.fn() }, finished: new Promise(() => {}) };
  });
  Object.defineProperty(Element.prototype, 'animate', { configurable: true, value: animate });
  vi.stubGlobal('CSS', { supports: () => true });
  return { animate, cancel };
}

beforeEach(() => {
  vi.useFakeTimers({
    toFake: [
      'Date',
      'performance',
      'setTimeout',
      'clearTimeout',
      'requestAnimationFrame',
      'cancelAnimationFrame',
    ],
  });
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  vi.stubGlobal('location', { reload });
  sessionStorage.clear();
  localStorage.clear();
});

afterEach(() => {
  window.dispatchEvent(new Event('pagehide'));
  document.dispatchEvent(new Event('meowv:boot-ready'));
  document.body.replaceChildren();
  document.documentElement.removeAttribute('data-meowv-boot');
  sessionStorage.clear();
  localStorage.clear();
  reload.mockClear();
  if (originalAnimate) Object.defineProperty(Element.prototype, 'animate', originalAnimate);
  else Reflect.deleteProperty(Element.prototype, 'animate');
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it('keeps 90% progress and blocks input until the desktop can show its background', async () => {
  const { root, screen, progress, startup } = loadEntry();
  const overlays = document.getElementById('meowv-os-global-overlays')!;
  expect(root.hasAttribute('inert')).toBe(true);
  startup.report('entry');
  startup.report('layout');
  startup.report('account');
  expect(progress.getAttribute('aria-valuenow')).toBe('75');
  startup.report('route');
  const events: string[] = [];
  document.addEventListener('meowv:boot-ready', () => events.push('ready'), { once: true });
  document.addEventListener('meowv:boot-completed', () => events.push('completed'), { once: true });
  const shortcut = vi.fn();
  const input = new AbortController();
  window.addEventListener('keydown', shortcut, { signal: input.signal });
  const prepare = vi.fn(
    (timeoutMs: number) => new Promise<void>((resolve) => setTimeout(resolve, timeoutMs)),
  );
  const finished = startup.finish(prepare);
  await startup.finish(prepare);
  expect(prepare).toHaveBeenCalledExactlyOnceWith(350, expect.any(AbortSignal));
  expect(progress.getAttribute('aria-valuenow')).toBe('90');
  expect(screen.dataset.state).toBe('preparing');
  expect(events).toEqual([]);
  expect(overlays.hasAttribute('inert')).toBe(true);
  window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space' }));
  expect(shortcut).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(350);
  await finished;
  expect(events).toEqual(['ready', 'completed']);
  expect(progress.getAttribute('aria-valuenow')).toBe('100');
  expect(root.hasAttribute('inert')).toBe(false);
  expect(overlays.hasAttribute('inert')).toBe(false);
  expect(screen.isConnected).toBe(false);
  expect(document.documentElement.hasAttribute('data-meowv-boot')).toBe(false);
  window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space' }));
  expect(shortcut).toHaveBeenCalledOnce();
  input.abort();
  expect(vi.getTimerCount()).toBe(0);
});

it('plays the full animation even when the first startup is fast', async () => {
  const { animate, cancel } = enableAnimations();
  const { root, screen, startup } = loadEntry();
  root.innerHTML = `
    <div data-desktop-root>
      <section data-page-drop="0">
        <div id="far-icon" data-boot-layer="icon"></div>
        <div id="near-icon" data-boot-layer="icon"></div>
      </section>
      <section data-page-drop="1" inert><div data-boot-layer="icon"></div></section>
      <div data-wallpaper-surface data-boot-dynamic-wallpaper></div>
      <nav data-window-dock><ul data-dock-tray inert></ul></nav>
    </div>`;
  const logo = screen.querySelector('svg')!;
  const far = root.querySelector('#far-icon')!;
  const near = root.querySelector('#near-icon')!;
  const wallpaper = root.querySelector('[data-wallpaper-surface]')!;
  vi.spyOn(screen, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 1200, 800));
  vi.spyOn(logo, 'getBoundingClientRect').mockReturnValue(new DOMRect(560, 320, 80, 80));
  vi.spyOn(far, 'getBoundingClientRect').mockReturnValue(new DOMRect(50, 50, 60, 60));
  vi.spyOn(near, 'getBoundingClientRect').mockReturnValue(new DOMRect(560, 400, 60, 60));

  const finished = startup.finish();
  expect(screen.dataset.state).toBe('revealing');
  expect(screen.style.getPropertyValue('--boot-y')).toBe('360px');
  expect(screen.style.getPropertyValue('--boot-radius')).toBe('-64px');
  const delay = (element: Element) => {
    const index = animate.mock.contexts.indexOf(element);
    return animate.mock.calls[index][1].delay!;
  };
  expect(delay(near)).toBeLessThan(delay(far));
  expect(animate.mock.contexts).toContain(wallpaper);
  expect(animate.mock.contexts).not.toContain(
    root.querySelector('[data-page-drop][inert] [data-boot-layer]'),
  );
  expect(animate.mock.contexts).not.toContain(root.querySelector('[data-dock-tray]'));
  await vi.advanceTimersByTimeAsync(500);
  expect(screen.dataset.reveal).toBe('radial');
  expect(Number.parseFloat(screen.style.getPropertyValue('--boot-radius'))).toBeGreaterThan(0);
  expect(root.hasAttribute('inert')).toBe(true);
  await vi.advanceTimersByTimeAsync(590);
  expect(root.hasAttribute('inert')).toBe(true);
  await vi.advanceTimersByTimeAsync(125);
  await finished;
  expect(cancel).toHaveBeenCalledTimes(animate.mock.calls.length);
  expect(screen.isConnected).toBe(false);
});

it('uses the quick radial reveal for a recent start and cleans up when resized', async () => {
  const { animate } = enableAnimations();
  localStorage.setItem(LAST_START_KEY, String(Date.now()));
  const { root, screen, startup } = loadEntry();
  root.innerHTML = '<div data-desktop-root></div>';
  const finished = startup.finish();
  expect(animate.mock.calls[0][1].duration).toBe(60);
  await vi.advanceTimersByTimeAsync(300);
  expect(screen.dataset.reveal).toBe('radial');
  expect(root.hasAttribute('inert')).toBe(true);
  window.dispatchEvent(new Event('resize'));
  await finished;
  expect(root.hasAttribute('inert')).toBe(false);
  expect(screen.isConnected).toBe(false);
  expect(vi.getTimerCount()).toBe(0);
});

it('uses the quick reveal when browser storage is blocked', async () => {
  const { animate } = enableAnimations();
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
    throw new Error('blocked');
  });
  const { root, screen, startup } = loadEntry();
  root.innerHTML = '<div data-desktop-root></div>';
  const finished = startup.finish();
  expect(animate.mock.calls[0][1].duration).toBe(60);
  await vi.advanceTimersByTimeAsync(500);
  await finished;
  expect(screen.isConnected).toBe(false);
});

it('reduces effects only after repeated slow frames and can finish the reveal early', async () => {
  const { animate } = enableAnimations();
  const { root, screen, startup } = loadEntry();
  root.innerHTML = '<div data-desktop-root><div data-wallpaper-surface></div></div>';
  const wallpaper = root.querySelector('[data-wallpaper-surface]')!;
  let frameInterval = 16;
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) =>
    window.setTimeout(() => callback(performance.now()), frameInterval),
  );
  vi.stubGlobal('cancelAnimationFrame', (id: number) => clearTimeout(id));
  const finished = startup.finish();
  await vi.advanceTimersByTimeAsync(260);
  expect(Number(screen.style.getPropertyValue('--boot-glow-opacity'))).toBeGreaterThan(0);

  frameInterval = 42;
  await vi.advanceTimersByTimeAsync(70);
  expect(Number(screen.style.getPropertyValue('--boot-glow-opacity'))).toBeGreaterThan(0);
  await vi.advanceTimersByTimeAsync(130);
  expect(screen.style.getPropertyValue('--boot-glow-opacity')).toBe('');
  const wallpaperAnimation = animate.mock.results[animate.mock.contexts.indexOf(wallpaper)].value;
  await vi.advanceTimersByTimeAsync(175);
  expect(wallpaperAnimation?.effect.setKeyframes).toHaveBeenCalledWith([
    { scale: '1.035' },
    { scale: '1' },
  ]);
  await vi.advanceTimersByTimeAsync(175);
  expect(animate.mock.contexts).toContain(screen);
  await vi.advanceTimersByTimeAsync(175);
  await finished;
  expect(screen.isConnected).toBe(false);
  expect(root.hasAttribute('inert')).toBe(false);
});

it('fades if masking is unsupported and the watchdog removes a stalled animation', async () => {
  const { animate } = enableAnimations();
  vi.stubGlobal('CSS', { supports: () => false });
  const { root, screen, startup } = loadEntry();
  root.innerHTML = '<div data-desktop-root></div>';
  const finished = startup.finish();
  expect(animate.mock.contexts).toContain(screen);
  expect(screen.dataset.reveal).toBeUndefined();
  await vi.advanceTimersByTimeAsync(1500);
  await finished;
  expect(screen.isConnected).toBe(false);
  expect(reload).not.toHaveBeenCalled();
});

it('finishes the boot without a reload if animation setup throws', async () => {
  const { animate } = enableAnimations();
  animate.mockImplementation(() => {
    throw new Error('animation unavailable');
  });
  const { root, screen, startup } = loadEntry();
  await startup.finish();
  expect(root.hasAttribute('inert')).toBe(false);
  expect(screen.isConnected).toBe(false);
  expect(reload).not.toHaveBeenCalled();
});

it.each(['reduced motion', 'a hidden tab'])('skips animation for %s', async (setting) => {
  const { animate } = enableAnimations();
  if (setting === 'reduced motion') vi.stubGlobal('matchMedia', () => ({ matches: true }));
  else vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
  const { screen, startup } = loadEntry();
  await startup.finish();
  expect(animate).not.toHaveBeenCalled();
  expect(screen.isConnected).toBe(false);
  expect(vi.getTimerCount()).toBe(0);
});

it.each(['entry resource', 'timeout', 'initialization'])(
  'reloads once after %s failure',
  (failure) => {
    const { root, screen, progress, startup } = loadEntry();
    startup.report('entry');
    if (failure === 'timeout') vi.advanceTimersByTime(15_000);
    else if (failure === 'initialization') startup.fail();
    else document.querySelector('script[type="module"]')!.dispatchEvent(new Event('error'));

    expect(screen.dataset.state).toBe('failed');
    expect(reload).toHaveBeenCalledOnce();
    expect(document.getElementById('meowv-boot-recovery')).toBeNull();
    expect(document.getElementById('meowv-boot-reload')).toBeNull();
    expect(document.querySelector('noscript')).toBeNull();
    expect(document.querySelector('button')).toBeNull();
    startup.report('route');
    startup.finish();
    expect(progress.getAttribute('aria-valuenow')).toBe('20');
    expect(root.hasAttribute('inert')).toBe(true);
    expect(screen.isConnected).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  },
);

it('does not reload again when a retry also fails', () => {
  sessionStorage.setItem('meowv-boot-retried', '1');
  const { screen, startup } = loadEntry();
  startup.fail();

  expect(screen.dataset.state).toBe('failed');
  expect(reload).not.toHaveBeenCalled();
});

it('still honors the initialization timeout while preparing the wallpaper', async () => {
  const { root, screen, progress, startup } = loadEntry();
  await vi.advanceTimersByTimeAsync(14_900);
  startup.report('route');
  const visualAborted = vi.fn();
  const finished = startup.finish(
    (_, signal) =>
      new Promise<void>((resolve) => {
        signal.addEventListener(
          'abort',
          () => {
            visualAborted();
            resolve();
          },
          { once: true },
        );
      }),
  );
  await vi.advanceTimersByTimeAsync(100);
  await finished;
  expect(visualAborted).toHaveBeenCalledOnce();
  expect(screen.dataset.state).toBe('failed');
  expect(progress.getAttribute('aria-valuenow')).toBe('90');
  expect(root.hasAttribute('inert')).toBe(true);
  expect(reload).toHaveBeenCalledOnce();
});

it('clears the retry flag after a successful start', () => {
  sessionStorage.setItem('meowv-boot-retried', '1');
  const { startup } = loadEntry();
  startup.finish();

  expect(sessionStorage.getItem('meowv-boot-retried')).toBeNull();
  expect(reload).not.toHaveBeenCalled();
});
