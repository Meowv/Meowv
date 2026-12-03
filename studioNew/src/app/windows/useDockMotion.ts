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

export function useDockMotion(host: Ref<HTMLElement | null>) {
  const flights = new Map<string, Flight>();
  // The store minimizes immediately. Only the rendering is kept alive until the effect ends.
  const departing = ref(new Set<string>());
  const preference =
    typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : undefined;

  function cancel(id: string): void {
    const flight = flights.get(id);
    flights.delete(id);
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
    return rect.left >= tray.left && rect.right <= tray.right ? rect : undefined;
  }

  function finish(id: string, flight: Flight): void {
    if (flights.get(id) === flight) cancel(id);
  }

  function play(
    id: string,
    flight: Flight,
    element: HTMLElement,
    frames: Keyframe[],
    restoring: boolean,
  ): void {
    flight.animation = element.animate(frames, {
      duration: restoring ? 365 : 315,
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
    const destination = dockRect(key);
    if (!element || !destination || !canAnimate(element)) return;
    const rect = element.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const flight: Flight = {};
    flights.set(id, flight);
    departing.value.add(id);
    play(id, flight, element, genieFrames(rect, destination), false);
  }

  function restore(
    id: string,
    key: string,
    frameFor: () => HTMLElement | null | undefined,
    fallbackOrigin?: DOMRect,
  ): void {
    cancel(id);
    if (preference?.matches) return;
    const flight: Flight = {};
    flights.set(id, flight);
    void nextTick(() => {
      if (flights.get(id) !== flight) return;
      const element = frameFor();
      const rect = element?.getBoundingClientRect();
      const origin = dockRect(key) ?? fallbackOrigin;
      if (!element || !rect?.width || !rect.height || !origin || !canAnimate(element)) {
        finish(id, flight);
        return;
      }
      play(id, flight, element, genieFrames(rect, origin), true);
    });
  }

  preference?.addEventListener?.('change', cancelAll);
  onBeforeUnmount(() => {
    preference?.removeEventListener?.('change', cancelAll);
    cancelAll();
  });
  return { departing, minimize, restore, forget: cancel, cancelAll };
}
