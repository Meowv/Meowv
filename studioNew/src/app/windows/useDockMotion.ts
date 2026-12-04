import type { MinimizeEffect } from '@/domain/dock';
import { nextTick, onBeforeUnmount, ref, type Ref } from 'vue';
import { animateGenie } from './genieMotion';
import { motionPresets } from './motionPresets';

type Flight = { key: string; restoring: boolean; animation?: Animation; mesh?: ReturnType<typeof animateGenie> };

function scaleFrames(frame: DOMRect, dock: DOMRect): Keyframe[] {
  const x = dock.x + dock.width / 2 - frame.x - frame.width / 2;
  const y = dock.y + dock.height / 2 - frame.y - frame.height / 2;
  const scale = Math.min(1, dock.width / frame.width, dock.height / frame.height);
  return [
    { offset: 0, transform: 'none', opacity: 1 },
    { offset: 0.78, transform: `translate3d(${x * 0.78}px,${y * 0.78}px,0) scale(${1 + (scale - 1) * 0.78})`, opacity: 1 },
    { offset: 1, transform: `translate3d(${x}px,${y}px,0) scale(${scale})`, opacity: 0.08 },
  ];
}

export function useDockMotion(host: Ref<HTMLElement | null>, effect: () => MinimizeEffect) {
  const flights = new Map<string, Flight>();
  const layouts = new Map<string, { animation?: Animation }>();
  const flying = ref(0);
  const departing = ref(new Set<string>());
  const preference = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : undefined;

  function cancelLayout(id: string): void {
    const previous = layouts.get(id);
    layouts.delete(id);
    previous?.animation?.cancel();
  }

  function cancel(id: string): void {
    const flight = flights.get(id);
    if (flights.delete(id)) flying.value--;
    flight?.animation?.cancel();
    flight?.mesh?.cancel();
    departing.value.delete(id);
    cancelLayout(id);
  }

  function cancelAll(): void {
    for (const id of flights.keys()) cancel(id);
    for (const id of layouts.keys()) cancelLayout(id);
  }

  function canAnimate(element: HTMLElement): boolean {
    return !preference?.matches && typeof element.animate === 'function';
  }

  function dockRect(key: string): DOMRect | undefined {
    const item = host.value?.querySelector<HTMLElement>(`[data-dock-item="${CSS.escape(key)}"]`);
    const tray = item?.closest('[data-dock-tray]')?.getBoundingClientRect();
    const rect = (item?.querySelector('.window-dock-icon') ?? item)?.getBoundingClientRect();
    if (!tray || !rect?.width || !rect.height) return undefined;
    if (rect.left < tray.left - 1 || rect.right > tray.right + 1) return undefined;
    const nav = item?.closest('[data-window-dock]')?.getBoundingClientRect();
    return nav?.height ? new DOMRect(rect.x, rect.y + nav.top - tray.top, rect.width, rect.height) : rect;
  }

  function finish(id: string, flight: Flight): void {
    if (flights.get(id) === flight) cancel(id);
  }

  function reverse(id: string, key: string, restoring: boolean): boolean {
    const flight = flights.get(id);
    if (!flight || flight.key !== key || flight.restoring === restoring || preference?.matches) return false;
    if (flight.mesh) flight.mesh.reverse();
    else if (flight.animation?.reverse) flight.animation.reverse();
    else return false;
    flight.restoring = restoring;
    if (restoring) departing.value.delete(id);
    else departing.value.add(id);
    return true;
  }

  function play(id: string, flight: Flight, element: HTMLElement, frame: DOMRect, dock: DOMRect): void {
    if (effect() === 'genie' && host.value && ![...flights.values()].some(other => other.mesh)) {
      flight.mesh = animateGenie(host.value, element, frame, dock, flight.restoring, () => finish(id, flight));
      if (flight.mesh) return;
    }
    // Snapshots of embedded or especially large surfaces fall back to the live rectangular transition.
    const frames = scaleFrames(frame, dock);
    flight.animation = element.animate(flight.restoring ? frames.reverse().map(frame => ({
      ...frame, offset: 1 - (frame.offset ?? 0),
    })) : frames, {
      duration: flight.restoring ? motionPresets.window.restore : motionPresets.window.minimize,
      easing: motionPresets.easing,
      fill: 'both',
    });
    void flight.animation.finished.then(() => finish(id, flight), () => finish(id, flight));
  }

  function minimize(id: string, key: string, element?: HTMLElement | null, fallbackDestination?: DOMRect): void {
    if (reverse(id, key, false)) return;
    const rect = element?.getBoundingClientRect();
    cancel(id);
    if (effect() === 'off') return;
    const destination = dockRect(key) ?? fallbackDestination;
    if (!element || !rect?.width || !rect.height || !destination || !canAnimate(element)) return;
    const flight: Flight = { key, restoring: false };
    flights.set(id, flight);
    flying.value++;
    departing.value.add(id);
    play(id, flight, element, rect, destination);
  }

  function restore(id: string, key: string, frameFor: () => HTMLElement | null | undefined, fallbackOrigin?: DOMRect): void {
    if (reverse(id, key, true)) return;
    cancel(id);
    if (preference?.matches || effect() === 'off') return;
    const flight: Flight = { key, restoring: true };
    flights.set(id, flight);
    flying.value++;
    void nextTick(() => {
      if (flights.get(id) !== flight) return;
      const element = frameFor();
      const rect = element?.getBoundingClientRect();
      const origin = dockRect(key) ?? fallbackOrigin;
      if (!element || !rect?.width || !rect.height || !origin || !canAnimate(element)) {
        finish(id, flight);
        return;
      }
      play(id, flight, element, rect, origin);
    });
  }

  function transitionRect(id: string, element: HTMLElement | null | undefined, update: () => void): void {
    const before = element?.getBoundingClientRect();
    const beforeRadius = element ? getComputedStyle(element).borderRadius : undefined;
    cancelLayout(id);
    update();
    if (!element || !before?.width || !before.height || !canAnimate(element) || flights.has(id)) return;
    const layout: { animation?: Animation } = {};
    layouts.set(id, layout);
    void nextTick(() => {
      if (layouts.get(id) !== layout) return;
      const after = element.getBoundingClientRect();
      if (!element.isConnected || !after.width || !after.height ||
        (before.x === after.x && before.y === after.y && before.width === after.width && before.height === after.height)) {
        cancelLayout(id);
        return;
      }
      const frames = [
        { transform: `translate3d(${before.x - after.x}px,${before.y - after.y}px,0) scale(${before.width / after.width},${before.height / after.height})`, borderRadius: beforeRadius, transformOrigin: '0 0' },
        { transform: 'none', borderRadius: getComputedStyle(element).borderRadius, transformOrigin: '0 0' },
      ];
      layout.animation = element.animate(frames, { duration: motionPresets.window.resize, easing: motionPresets.easing });
      const done = () => { if (layouts.get(id) === layout) layouts.delete(id); };
      void layout.animation.finished.then(done, done);
    });
  }

  preference?.addEventListener?.('change', cancelAll);
  onBeforeUnmount(() => {
    preference?.removeEventListener?.('change', cancelAll);
    cancelAll();
  });
  return { flying, departing, minimize, restore, transitionRect, cancelLayout, forget: cancel, cancelAll };
}
