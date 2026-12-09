import { computed, onBeforeUnmount, shallowRef, type Ref } from 'vue';
import {
  CONTROL_SPANS,
  type ControlCenterItem,
  type ControlPosition,
  type ControlSize,
} from '@/domain/controlCenter';
import { CONTROL_COLUMNS, CONTROL_GAP, controlItem, planControlPlacement } from './layout';
import { getControlDefinition } from './registry';
import type { useControlCenterStore } from './store';

interface Subject {
  origin: 'gallery' | 'grid' | 'menu';
  id: string;
  size: ControlSize;
}

type Target =
  | { kind: 'grid'; position: ControlPosition; items: ControlCenterItem[] }
  | { kind: 'menu'; before?: string };

export function useControlDrag(
  store: ReturnType<typeof useControlCenterStore>,
  grid: Ref<HTMLElement | undefined>,
  scroller: Ref<HTMLElement | undefined>,
) {
  const ghost = shallowRef<Subject & { x: number; y: number }>();
  const target = shallowRef<Target>();
  const preview = computed(() =>
    target.value?.kind === 'grid' ? target.value.items : store.items,
  );
  let interaction:
    | (Subject & { pointer: number; x: number; y: number; offsetX: number; offsetY: number })
    | undefined;
  let frame = 0;
  let released: { x: number; y: number; until: number } | undefined;

  function positionAt(x: number, y: number): ControlPosition | undefined {
    const bounds = grid.value?.getBoundingClientRect();
    const view = scroller.value?.getBoundingClientRect();
    const drag = interaction;
    if (
      !bounds ||
      !view ||
      !drag ||
      x < bounds.left ||
      x > bounds.right ||
      y < Math.max(bounds.top, view.top) ||
      y > Math.min(bounds.bottom, view.bottom)
    )
      return;
    const pitch = (bounds.width + CONTROL_GAP) / CONTROL_COLUMNS;
    const span = CONTROL_SPANS[drag.size];
    return {
      col: Math.max(
        0,
        Math.min(CONTROL_COLUMNS - span.cols, Math.round((x - bounds.left - drag.offsetX) / pitch)),
      ),
      row: Math.max(0, Math.round((y - bounds.top - drag.offsetY) / pitch)),
    };
  }

  function detect(x: number, y: number): Target | undefined {
    const drag = interaction;
    if (!drag) return;
    const pinZone = document.querySelector<HTMLElement>('[data-control-pin-zone]');
    const zone = pinZone?.getBoundingClientRect();
    if (
      zone &&
      x >= zone.left &&
      x <= zone.right &&
      y >= zone.top &&
      y <= zone.bottom &&
      getControlDefinition(drag.id)?.supportsMenuBar
    ) {
      const pin = [...pinZone!.querySelectorAll<HTMLElement>('[data-control-pin]')].find(
        (element) => {
          const bounds = element.getBoundingClientRect();
          return element.dataset.controlPin !== drag.id && x < bounds.left + bounds.width / 2;
        },
      );
      return { kind: 'menu', before: pin?.dataset.controlPin };
    }
    if (drag.origin === 'menu') return;
    const existing = store.items.find((item) => item.controlId === drag.id);
    if (drag.origin === 'gallery' && existing) return;
    const position = positionAt(x, y);
    if (!position) return;
    const previous = target.value;
    if (
      previous?.kind === 'grid' &&
      previous.position.col === position.col &&
      previous.position.row === position.row
    )
      return previous;
    const items = planControlPlacement(
      store.items,
      existing ?? controlItem(drag.id, drag.size),
      position,
    );
    if (items) return { kind: 'grid', position, items };
  }

  function scroll() {
    frame = 0;
    const current = ghost.value;
    const view = scroller.value;
    if (!current || !view || current.origin === 'menu') return;
    const box = view.getBoundingClientRect();
    if (
      current.x < box.left ||
      current.x > box.right ||
      current.y < box.top ||
      current.y > box.bottom
    )
      return;
    const edge = 32;
    const direction = current.y < box.top + edge ? -1 : current.y > box.bottom - edge ? 1 : 0;
    if (!direction) return;
    const before = view.scrollTop;
    view.scrollTop += 9 * direction;
    if (before === view.scrollTop) return;
    target.value = detect(current.x, current.y);
    frame = requestAnimationFrame(scroll);
  }

  function update(event: PointerEvent) {
    const drag = interaction;
    if (!drag || drag.pointer !== event.pointerId) return;
    const x = event.clientX;
    const y = event.clientY;
    if (!ghost.value && Math.hypot(x - drag.x, y - drag.y) < 6) return;
    if (event.cancelable) event.preventDefault();
    ghost.value = { origin: drag.origin, id: drag.id, size: drag.size, x, y };
    target.value = detect(x, y);
    if (!frame) frame = requestAnimationFrame(scroll);
  }

  function cleanup() {
    if (ghost.value && !released)
      released = { x: ghost.value.x, y: ghost.value.y, until: performance.now() + 350 };
    interaction = undefined;
    ghost.value = undefined;
    target.value = undefined;
    cancelAnimationFrame(frame);
    frame = 0;
    window.removeEventListener('pointermove', update, true);
    window.removeEventListener('pointerup', finish, true);
    window.removeEventListener('pointercancel', pointerCancel, true);
    window.removeEventListener('blur', cleanup);
  }

  function pointerCancel(event: PointerEvent) {
    if (interaction?.pointer === event.pointerId) cleanup();
  }

  function finish(event: PointerEvent) {
    const drag = interaction;
    if (!drag || drag.pointer !== event.pointerId) return;
    if (ghost.value) {
      released = { x: event.clientX, y: event.clientY, until: performance.now() + 350 };
      const drop = detect(event.clientX, event.clientY);
      if (drop?.kind === 'menu') store.pin(drag.id, drop.before);
      if (drop?.kind === 'grid') {
        if (drag.origin === 'grid') store.move(controlItem(drag.id, drag.size).id, drop.position);
        else store.add(drag.id, drag.size, drop.position);
      }
    }
    cleanup();
  }

  function begin(event: PointerEvent, subject: Subject) {
    if (event.button !== 0 || !event.isPrimary || interaction) return;
    const trigger = event.currentTarget as HTMLElement;
    const bounds = trigger.getBoundingClientRect();
    const offsetX =
      subject.origin === 'grid' ? event.clientX - bounds.left : Math.min(bounds.width / 2, 30);
    const offsetY =
      subject.origin === 'grid' ? event.clientY - bounds.top : Math.min(bounds.height / 2, 30);
    released = undefined;
    interaction = {
      ...subject,
      pointer: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      offsetX,
      offsetY,
    };
    window.addEventListener('pointermove', update, { capture: true, passive: false });
    window.addEventListener('pointerup', finish, true);
    window.addEventListener('pointercancel', pointerCancel, true);
    window.addEventListener('blur', cleanup);
    // Implicit touch capture can otherwise leave a synthesized click on the starting button.
    if (event.pointerType === 'touch' && trigger.hasPointerCapture(event.pointerId))
      trigger.releasePointerCapture(event.pointerId);
  }

  function cancel() {
    if (!ghost.value) return false;
    cleanup();
    return true;
  }

  function suppressClick(event: MouseEvent) {
    if (
      !released ||
      !event.detail ||
      performance.now() > released.until ||
      Math.hypot(event.clientX - released.x, event.clientY - released.y) > 8
    )
      return false;
    released = undefined;
    event.preventDefault();
    event.stopPropagation();
    return true;
  }

  onBeforeUnmount(cleanup);
  return { ghost, target, preview, begin, cancel, suppressClick };
}
