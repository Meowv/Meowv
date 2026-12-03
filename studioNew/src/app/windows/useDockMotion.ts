import type { MinimizeEffect } from '@/domain/dock';
import { nextTick, onBeforeUnmount, ref, type Ref } from 'vue';

type Flight = { animation?: Animation };

const outline = 'polygon(0 0, 50% 0, 100% 0, 100% 50%, 100% 100%, 50% 100%, 0 100%, 0 50%)';

function genieFrames(frame: DOMRect, dock: DOMRect): Keyframe[] {
  const x = dock.left + dock.width / 2 - frame.left - frame.width / 2;
  const y = dock.top + dock.height / 2 - frame.top - frame.height / 2;
  const aim = Math.max(27, Math.min(73, 50 + (x / frame.width) * 26));
  const width = Math.min(1, dock.width / frame.width);
  const height = Math.min(1, dock.height / frame.height);
  const move = (travel: number, sx: number, sy: number) =>
    `translate3d(${x * travel}px,${y * travel}px,0) scale(${sx},${sy})`;
  return [
    { offset: 0, transform: 'none', clipPath: outline, opacity: 1 },
    {
      offset: 0.25,
      transform: move(0.1, 0.97, 0.95),
      opacity: 1,
      clipPath: `polygon(0 0, 50% 0, 100% 0, 92% 55%, ${aim + 23}% 100%, ${aim}% 100%, ${aim - 23}% 100%, 8% 55%)`,
    },
    {
      offset: 0.68,
      transform: move(0.57, 0.69, 0.54),
      opacity: 0.94,
      clipPath: `polygon(8% 0, 50% 0, 92% 0, ${aim + 22}% 55%, ${aim + 9}% 100%, ${aim}% 100%, ${aim - 9}% 100%, ${aim - 22}% 55%)`,
    },
    { offset: 1, transform: move(1, width, height), clipPath: outline, opacity: 0.08 },
  ];
}

function scaleFrames(frame: DOMRect, dock: DOMRect): Keyframe[] {
  const x = dock.x + dock.width / 2 - frame.x - frame.width / 2;
  const y = dock.y + dock.height / 2 - frame.y - frame.height / 2;
  const scale = Math.min(1, dock.width / frame.width, dock.height / frame.height);
  return [
    { transform: 'none', opacity: 1 },
    { transform: `translate3d(${x}px,${y}px,0) scale(${scale})`, opacity: 0.12 },
  ];
}

export function useDockMotion(host: Ref<HTMLElement | null>, effect: () => MinimizeEffect) {
  const flights = new Map<string, Flight>();
  // The store minimizes immediately. Only the rendering is kept alive until the effect ends.
  const flying = ref(0);
  const departing = ref(new Set<string>());
  const preference =
    typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : undefined;

  function cancel(id: string): void {
    const flight = flights.get(id);
    if (flights.delete(id)) flying.value--;
    flight?.animation?.cancel();
    departing.value.delete(id);
  }

  function cancelAll(): void {
    for (const id of flights.keys()) cancel(id);
  }

  function canAnimate(element: HTMLElement): boolean {
    return !preference?.matches && typeof element.animate === 'function';
  }

  function dockRect(key: string): DOMRect | undefined {
    const item = host.value?.querySelector<HTMLElement>(`[data-dock-item="${CSS.escape(key)}"]`);
    const tray = item?.closest('[data-dock-tray]')?.getBoundingClientRect();
    const rect = item?.getBoundingClientRect();
    if (!tray || !rect?.width || !rect.height || item?.closest('[inert]')) return undefined;
    if (rect.left < tray.left - 1 || rect.right > tray.right + 1) return undefined;
    const nav = item?.closest('[data-window-dock]')?.getBoundingClientRect();
    return nav ? new DOMRect(rect.x, rect.y + nav.top - tray.top, rect.width, rect.height) : rect;
  }

  function finish(id: string, flight: Flight): void {
    if (flights.get(id) === flight) cancel(id);
  }

  function play(
    id: string,
    flight: Flight,
    element: HTMLElement,
    frame: DOMRect,
    dock: DOMRect,
    restoring: boolean,
  ): void {
    const genie = effect() === 'genie';
    flight.animation = element.animate(genie ? genieFrames(frame, dock) : scaleFrames(frame, dock), {
      duration: genie ? 365 : 240,
      easing: restoring ? 'cubic-bezier(.19,.8,.27,1)' : 'cubic-bezier(.43,.06,.67,.43)',
      direction: restoring ? 'reverse' : 'normal',
      fill: 'both',
    });
    void flight.animation.finished.then(
      () => finish(id, flight),
      () => finish(id, flight),
    );
  }

  function minimize(id: string, key: string, element?: HTMLElement | null): void {
    cancel(id);
    if (effect() === 'off') return;
    const destination = dockRect(key);
    if (!element || !destination || !canAnimate(element)) return;
    const rect = element.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const flight: Flight = {};
    flights.set(id, flight);
    flying.value++;
    departing.value.add(id);
    play(id, flight, element, rect, destination, false);
  }

  function restore(
    id: string,
    key: string,
    frameFor: () => HTMLElement | null | undefined,
    fallbackOrigin?: DOMRect,
  ): void {
    cancel(id);
    if (preference?.matches || effect() === 'off') return;
    const flight: Flight = {};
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
      play(id, flight, element, rect, origin, true);
    });
  }

  preference?.addEventListener?.('change', cancelAll);
  onBeforeUnmount(() => {
    preference?.removeEventListener?.('change', cancelAll);
    cancelAll();
  });
  return { flying, departing, minimize, restore, forget: cancel, cancelAll };
}
