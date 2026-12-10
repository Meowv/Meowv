import { nextTick, shallowRef, type Ref } from 'vue';
import { getControlDefinition, useControlCenterStore } from '@/features/control-center';

const DRAG_THRESHOLD = 6;
const CLICK_SUPPRESSION_MS = 350;

interface Interaction {
  id: string;
  pointer: number;
  x: number;
  y: number;
}

/** Meta 键（Windows 徽标 / Command）拖动时移动原图标并重排菜单栏右侧的已固定控件。 */
export function useMenuBarPinReorder(
  zone: Ref<HTMLElement | undefined>,
  bar: Ref<HTMLElement | undefined>,
) {
  const store = useControlCenterStore();
  const removingId = shallowRef<string>();
  let interaction: Interaction | undefined;
  let element: HTMLElement | undefined;
  let grabX = 0;
  let grabY = 0;
  let offsetX = 0;
  let offsetY = 0;
  let started = false;
  let moveToken = 0;
  let released: { x: number; y: number; until: number } | undefined;

  function position(x: number, y: number) {
    if (!element || !started) return;
    const rect = element.getBoundingClientRect();
    offsetX = x - grabX - (rect.left - offsetX);
    offsetY = y - grabY - (rect.top - offsetY);
    element.style.transform = `translate(${offsetX}px, ${offsetY}px)`;
  }

  function outsideBar(x: number, y: number) {
    const rect = bar.value?.getBoundingClientRect();
    return !!rect && (x < rect.left || x > rect.right || y < rect.top || y > rect.bottom);
  }

  function drop(x: number, y: number) {
    const id = interaction?.id;
    if (!id) return;
    const zoneRect = zone.value?.getBoundingClientRect();
    if (
      !zoneRect ||
      x < zoneRect.left ||
      x > zoneRect.right ||
      y < zoneRect.top ||
      y > zoneRect.bottom
    )
      return;
    const pins = zone.value?.querySelectorAll<HTMLElement>('[data-control-pin]') ?? [];
    let before: string | undefined;
    for (const pin of pins) {
      if (pin.dataset.controlPin === id) continue;
      const rect = pin.getBoundingClientRect();
      if (x < rect.left + rect.width / 2) {
        before = pin.dataset.controlPin;
        break;
      }
    }
    store.pin(id, before);
  }

  function resetElement() {
    if (element) {
      element.style.transform = '';
      element.style.zIndex = '';
      delete element.dataset.menuPinDragging;
    }
    element = undefined;
  }

  function update(event: PointerEvent) {
    if (!interaction || event.pointerId !== interaction.pointer) return;
    const { clientX: x, clientY: y } = event;
    if (!started && Math.hypot(x - interaction.x, y - interaction.y) < DRAG_THRESHOLD) return;
    if (event.cancelable) event.preventDefault();
    started = true;
    removingId.value = outsideBar(x, y) ? interaction.id : undefined;
    const token = ++moveToken;
    drop(x, y);
    position(x, y);
    void nextTick(() => {
      if (token === moveToken) position(x, y);
    });
  }

  function cleanup() {
    window.removeEventListener('pointermove', update, true);
    window.removeEventListener('pointerup', finish, true);
    window.removeEventListener('pointercancel', pointerCancel, true);
    window.removeEventListener('blur', cleanup);
    interaction = undefined;
    resetElement();
    removingId.value = undefined;
    started = false;
    moveToken++;
  }

  function pointerCancel(event: PointerEvent) {
    if (interaction?.pointer === event.pointerId) cleanup();
  }

  function finish(event: PointerEvent) {
    if (!interaction || event.pointerId !== interaction.pointer) return;
    if (started) {
      if (removingId.value === interaction.id || outsideBar(event.clientX, event.clientY)) {
        store.unpin(interaction.id);
      } else {
        drop(event.clientX, event.clientY);
        released = {
          x: event.clientX,
          y: event.clientY,
          until: performance.now() + CLICK_SUPPRESSION_MS,
        };
      }
    }
    cleanup();
  }

  function begin(event: PointerEvent, id: string) {
    if (!event.metaKey || event.button !== 0 || !event.isPrimary || interaction) return;
    if (!getControlDefinition(id)?.supportsMenuBar || !store.menuBar.includes(id)) return;
    const trigger = event.currentTarget as HTMLElement | null;
    const pin = trigger?.closest<HTMLElement>('[data-control-pin]');
    if (!pin) return;
    const rect = pin.getBoundingClientRect();
    grabX = event.clientX - rect.left;
    grabY = event.clientY - rect.top;
    offsetX = 0;
    offsetY = 0;
    started = false;
    removingId.value = undefined;
    element = pin;
    pin.dataset.menuPinDragging = '';
    pin.style.zIndex = '1';
    interaction = { id, pointer: event.pointerId, x: event.clientX, y: event.clientY };
    released = undefined;
    window.addEventListener('pointermove', update, { capture: true, passive: false });
    window.addEventListener('pointerup', finish, true);
    window.addEventListener('pointercancel', pointerCancel, true);
    window.addEventListener('blur', cleanup);
    // Implicit touch capture can otherwise leave a synthesized click on the starting button.
    if (event.pointerType === 'touch' && trigger?.hasPointerCapture(event.pointerId))
      trigger.releasePointerCapture(event.pointerId);
  }

  function suppressClick(event: MouseEvent) {
    if (
      !released ||
      performance.now() > released.until ||
      Math.hypot(event.clientX - released.x, event.clientY - released.y) > 8
    )
      return false;
    released = undefined;
    event.preventDefault();
    event.stopPropagation();
    return true;
  }

  return { removingId, begin, cleanup, suppressClick };
}
