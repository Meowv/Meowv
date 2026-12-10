import { onBeforeUnmount, ref } from 'vue';

export interface StageDragSource {
  kind: 'window' | 'group';
  id: string;
  title: string;
}
export interface StageDragPreview {
  dx: number;
  dy: number;
  source: StageDragSource;
}
export type StageDrop = { group: string } | { separate: true } | { workspace: true } | undefined;

export function useStageDrag(
  resolve: (source: StageDragSource, event: PointerEvent) => StageDrop,
  commit: (source: StageDragSource, drop: NonNullable<StageDrop>) => void,
) {
  const preview = ref<StageDragPreview>();
  const target = ref<StageDrop>();
  let pointer: { id: number; x: number; y: number; source: StageDragSource } | undefined;
  let suppressUntil = 0;

  function begin(source: StageDragSource, event: PointerEvent): void {
    if (pointer || event.button !== 0 || !event.isPrimary) return;
    pointer = { id: event.pointerId, x: event.clientX, y: event.clientY, source };
    suppressUntil = 0;
    window.addEventListener('pointermove', move, { passive: false });
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', cancel);
    window.addEventListener('blur', cancel);
    window.addEventListener('keydown', keydown, true);
  }

  function move(event: PointerEvent): void {
    if (!pointer || pointer.id !== event.pointerId) return;
    if (!preview.value && Math.hypot(event.clientX - pointer.x, event.clientY - pointer.y) < 8)
      return;
    if (event.cancelable) event.preventDefault();
    preview.value = {
      dx: event.clientX - pointer.x,
      dy: event.clientY - pointer.y,
      source: pointer.source,
    };
    target.value = resolve(pointer.source, event);
  }

  function cleanup(): void {
    pointer = undefined;
    preview.value = undefined;
    target.value = undefined;
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', end);
    window.removeEventListener('pointercancel', cancel);
    window.removeEventListener('blur', cancel);
    window.removeEventListener('keydown', keydown, true);
  }

  function end(event: PointerEvent): void {
    if (!pointer || pointer.id !== event.pointerId) return;
    const { source } = pointer;
    const moved = !!preview.value;
    const drop = moved ? resolve(source, event) : undefined;
    cleanup();
    if (moved) suppressUntil = Date.now() + 180;
    if (drop) commit(source, drop);
  }

  function cancel(): void {
    if (preview.value) suppressUntil = Date.now() + 180;
    cleanup();
  }

  function keydown(event: KeyboardEvent): void {
    if (event.key !== 'Escape') return;
    if (preview.value) {
      event.preventDefault();
      event.stopPropagation();
    }
    cancel();
  }

  function consumeClick(): boolean {
    const suppressed = Date.now() <= suppressUntil;
    suppressUntil = 0;
    return suppressed;
  }

  onBeforeUnmount(cleanup);
  return { preview, target, begin, cancel, consumeClick };
}
