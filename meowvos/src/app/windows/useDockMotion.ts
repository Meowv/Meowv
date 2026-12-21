import type { MinimizeEffect } from '@/domain/dock';
import { nextTick, onBeforeUnmount, onMounted, ref, watch, type Ref } from 'vue';
import { createGenieRenderer, type GenieMotion } from './genieMotion';
import { motionPresets } from './motionPresets';

type WindowMotion = { animation?: Animation; lights?: Animation };

type Flight = WindowMotion & {
  key: string;
  restoring: boolean;
  complete: () => void;
  controller: AbortController;
  mesh?: GenieMotion;
  settling?: boolean;
};

function animateLights(element: HTMLElement, frames: Keyframe[], timing: KeyframeAnimationOptions) {
  const lights = element.querySelector<HTMLElement>(
    ':scope > [data-window-header] .desktop-app-traffic',
  );
  if (lights?.offsetWidth) return lights.animate(frames, timing);
}

// 只对前往 Dock 的窗口淡出灯组。中间帧只设透明度，缩放比在首尾帧间线性插值。
export function dockLightFrames(scale: number, restoring: boolean): Keyframe[] {
  const frames = [
    { offset: 0, '--light-parent-x': 1, '--light-parent-y': 1, opacity: 1 },
    { offset: 0.45, opacity: 1 },
    { offset: 0.65, opacity: 0 },
    { offset: 1, '--light-parent-x': scale, '--light-parent-y': scale, opacity: 0 },
  ];
  return restoring
    ? frames.reverse().map((frame) => ({ ...frame, offset: 1 - frame.offset }))
    : frames;
}

function scaleFrames(frame: DOMRect, dock: DOMRect, scale: number): Keyframe[] {
  const x = dock.x + dock.width / 2 - frame.x - frame.width / 2;
  const y = dock.y + dock.height / 2 - frame.y - frame.height / 2;
  return [
    { offset: 0, transform: 'none', opacity: 1 },
    {
      offset: 0.78,
      transform: `translate3d(${x * 0.78}px,${y * 0.78}px,0) scale(${1 + (scale - 1) * 0.78})`,
      opacity: 1,
    },
    { offset: 1, transform: `translate3d(${x}px,${y}px,0) scale(${scale})`, opacity: 0.08 },
  ];
}

export function useDockMotion(
  host: Ref<HTMLElement | null>,
  effect: () => MinimizeEffect,
  dockTarget: (key: string, restoring: boolean) => DOMRect | undefined,
) {
  const flights = new Map<string, Flight>();
  const layouts = new Map<string, WindowMotion>();
  const flying = ref(0);
  const departing = ref(new Set<string>());
  const locked = ref(new Set<string>());
  const concealed = ref(new Set<string>());
  const preference =
    typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : undefined;
  const appearance =
    typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : undefined;
  let renderer: ReturnType<typeof createGenieRenderer>;
  let triedRenderer = false;
  let themeObserver: MutationObserver | undefined;

  function cancelLayout(id: string): void {
    const previous = layouts.get(id);
    layouts.delete(id);
    previous?.animation?.cancel();
    previous?.lights?.cancel();
  }

  function cancel(id: string): void {
    const flight = flights.get(id);
    if (flights.delete(id)) flying.value--;
    flight?.controller.abort();
    flight?.animation?.cancel();
    flight?.lights?.cancel();
    flight?.mesh?.cancel();
    concealed.value.delete(id);
    locked.value.delete(id);
    departing.value.delete(id);
    cancelLayout(id);
  }

  function finish(id: string, flight: Flight): void {
    if (flights.get(id) !== flight || flight.settling) return;
    flight.settling = true;
    flight.controller.abort();
    if (!flight.restoring) flight.complete();
    // Keep the last animation frame until Vue has committed the window's visibility.
    void nextTick(() => {
      if (flights.get(id) !== flight) return;
      cancel(id);
      if (flight.restoring) flight.complete();
    });
  }

  function cancelAll(): void {
    for (const [id, flight] of flights) finish(id, flight);
    for (const id of layouts.keys()) cancelLayout(id);
  }

  function canAnimate(element: HTMLElement): boolean {
    return !preference?.matches && typeof element.animate === 'function';
  }

  function reverse(id: string, key: string, restoring: boolean, complete: () => void): boolean {
    const flight = flights.get(id);
    if (!flight || flight.settling || flight.key !== key) return false;
    if (flight.restoring === restoring) return true;
    flight.restoring = restoring;
    flight.complete = complete;
    if (restoring) departing.value.delete(id);
    else departing.value.add(id);
    if (flight.mesh) flight.mesh.reverse();
    else if (flight.animation?.reverse) {
      flight.animation.reverse();
      flight.lights?.reverse();
    } else finish(id, flight);
    return true;
  }

  function playScale(
    id: string,
    flight: Flight,
    element: HTMLElement,
    frame: DOMRect,
    dock: DOMRect,
  ): void {
    if (!element.isConnected || !frame.width || !frame.height || !canAnimate(element)) {
      finish(id, flight);
      return;
    }
    const scale = Math.min(1, dock.width / frame.width, dock.height / frame.height);
    const timing: KeyframeAnimationOptions = {
      duration: flight.restoring ? motionPresets.window.restore : motionPresets.window.minimize,
      easing: motionPresets.easing,
      fill: 'both',
    };
    try {
      const frames = scaleFrames(frame, dock, scale);
      flight.animation = element.animate(
        flight.restoring
          ? frames.reverse().map((frame) => ({ ...frame, offset: 1 - (frame.offset ?? 0) }))
          : frames,
        timing,
      );
      flight.lights = animateLights(element, dockLightFrames(scale, flight.restoring), timing);
      concealed.value.delete(id);
      locked.value.add(id);
      void flight.animation.finished.then(
        () => finish(id, flight),
        () => finish(id, flight),
      );
    } catch {
      finish(id, flight);
    }
  }

  async function play(
    id: string,
    flight: Flight,
    frameFor: () => HTMLElement | null | undefined,
    fallback?: DOMRect,
  ): Promise<void> {
    if (flights.get(id) !== flight || flight.settling) return;
    const element = frameFor();
    const frame = element?.getBoundingClientRect();
    const dock = dockTarget(flight.key, flight.restoring) ?? fallback;
    if (
      !element ||
      !frame?.width ||
      !frame.height ||
      !dock?.width ||
      !dock.height ||
      getComputedStyle(element).visibility === 'hidden' ||
      preference?.matches
    ) {
      finish(id, flight);
      return;
    }

    if (effect() === 'genie' && host.value) {
      if (!triedRenderer || renderer?.unavailable) {
        renderer?.dispose();
        renderer = createGenieRenderer();
        triedRenderer = true;
      }
      if (renderer) {
        const handoff = () => {
          if (flights.get(id) !== flight || flight.settling) return false;
          const current = element.getBoundingClientRect();
          if (
            Math.abs(current.x - frame.x) > 0.5 ||
            Math.abs(current.y - frame.y) > 0.5 ||
            Math.abs(current.width - frame.width) > 0.5 ||
            Math.abs(current.height - frame.height) > 0.5
          )
            return false;
          concealed.value.add(id);
          locked.value.add(id);
          return true;
        };
        try {
          flight.mesh = await renderer.animate(
            host.value,
            element,
            frame,
            dock,
            flight.restoring,
            flight.controller.signal,
            handoff,
            (visible) => {
              if (flights.get(id) !== flight || flight.settling) return;
              if (visible) concealed.value.delete(id);
              else concealed.value.add(id);
            },
            () => finish(id, flight),
          );
        } catch {
          // Unsupported capture/render paths use the live window.
        }
        if (flights.get(id) !== flight || flight.settling) {
          flight.mesh?.cancel();
          return;
        }
        if (flight.mesh) return;
      }
    }
    playScale(id, flight, element, element.getBoundingClientRect(), dock);
  }

  function start(
    id: string,
    key: string,
    restoring: boolean,
    frameFor: () => HTMLElement | null | undefined,
    fallback: DOMRect | undefined,
    complete: () => void,
  ): void {
    if (reverse(id, key, restoring, complete)) return;
    cancel(id);
    if (document.hidden || preference?.matches || effect() === 'off') {
      complete();
      return;
    }
    const flight: Flight = { key, restoring, complete, controller: new AbortController() };
    flights.set(id, flight);
    flying.value++;
    if (restoring) {
      locked.value.add(id);
      concealed.value.add(id);
      void nextTick(() => play(id, flight, frameFor, fallback));
    } else {
      departing.value.add(id);
      void play(id, flight, frameFor, fallback);
    }
  }

  function minimize(
    id: string,
    key: string,
    frameFor: () => HTMLElement | null | undefined,
    fallback: DOMRect | undefined,
    complete: () => void,
  ): void {
    start(id, key, false, frameFor, fallback, complete);
  }

  function restore(
    id: string,
    key: string,
    frameFor: () => HTMLElement | null | undefined,
    fallback: DOMRect | undefined,
    complete: () => void,
  ): void {
    start(id, key, true, frameFor, fallback, complete);
  }

  function transitionRect(
    id: string,
    element: HTMLElement | null | undefined,
    update: () => void,
  ): void {
    const before = element?.getBoundingClientRect();
    const beforeRadius = element ? getComputedStyle(element).borderRadius : undefined;
    cancelLayout(id);
    update();
    if (!element || !before?.width || !before.height || !canAnimate(element) || flights.has(id))
      return;
    const layout: WindowMotion = {};
    layouts.set(id, layout);
    void nextTick(() => {
      if (layouts.get(id) !== layout) return;
      const after = element.getBoundingClientRect();
      if (
        !element.isConnected ||
        !after.width ||
        !after.height ||
        (before.x === after.x &&
          before.y === after.y &&
          before.width === after.width &&
          before.height === after.height)
      ) {
        cancelLayout(id);
        return;
      }
      const sx = before.width / after.width;
      const sy = before.height / after.height;
      const frames = [
        {
          transform: `translate3d(${before.x - after.x}px,${before.y - after.y}px,0) scale(${sx},${sy})`,
          borderRadius: beforeRadius,
          transformOrigin: '0 0',
        },
        {
          transform: 'none',
          borderRadius: getComputedStyle(element).borderRadius,
          transformOrigin: '0 0',
        },
      ];
      const timing = {
        duration: motionPresets.window.resize,
        easing: motionPresets.easing,
      };
      layout.animation = element.animate(frames, timing);
      layout.lights = animateLights(
        element,
        [
          { '--light-parent-x': sx, '--light-parent-y': sy },
          { '--light-parent-x': 1, '--light-parent-y': 1 },
        ],
        timing,
      );
      const done = () => {
        if (layouts.get(id) === layout) {
          layout.lights?.cancel();
          layouts.delete(id);
        }
      };
      void layout.animation.finished.then(done, done);
    });
  }

  function onVisibilityChange(): void {
    if (document.hidden) cancelAll();
  }

  watch(effect, cancelAll);
  onMounted(() => {
    preference?.addEventListener?.('change', cancelAll);
    appearance?.addEventListener?.('change', cancelAll);
    document.addEventListener('visibilitychange', onVisibilityChange);
    themeObserver = new MutationObserver(cancelAll);
    themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-meowv-os-appearance', 'style'],
    });
  });
  onBeforeUnmount(() => {
    preference?.removeEventListener?.('change', cancelAll);
    appearance?.removeEventListener?.('change', cancelAll);
    document.removeEventListener('visibilitychange', onVisibilityChange);
    themeObserver?.disconnect();
    for (const id of flights.keys()) cancel(id);
    for (const id of layouts.keys()) cancelLayout(id);
    renderer?.dispose();
  });
  return {
    flying,
    departing,
    locked,
    concealed,
    minimize,
    restore,
    transitionRect,
    cancelLayout,
    forget: cancel,
    cancelAll,
  };
}
