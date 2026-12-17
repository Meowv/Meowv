<script setup lang="ts">
import { defaultT } from '@/i18n';

const value = defineModel<number>({ required: true });
const props = withDefaults(
  defineProps<{ min?: number; max?: number; initial?: number; label?: string }>(),
  { min: 25, max: 72, initial: 39 },
);
let pointer: number | undefined;
function update(next: number) {
  value.value = Math.min(props.max, Math.max(props.min, next));
}
function down(event: PointerEvent) {
  if (!event.isPrimary || event.button !== 0 || pointer !== undefined) return;
  event.preventDefault();
  const element = event.currentTarget as HTMLElement;
  element.focus({ preventScroll: true });
  pointer = event.pointerId;
  element.setPointerCapture(event.pointerId);
}
function move(event: PointerEvent) {
  if (pointer !== event.pointerId) return;
  const box = (event.currentTarget as HTMLElement).parentElement?.getBoundingClientRect();
  if (box?.width) update(((event.clientX - box.left) / box.width) * 100);
}
function end(event: PointerEvent) {
  if (event.pointerId === pointer) pointer = undefined;
}
function key(event: KeyboardEvent) {
  if (event.isComposing || event.keyCode === 229 || event.altKey || event.ctrlKey || event.metaKey)
    return;
  const step = event.shiftKey ? 10 : 2;
  switch (event.key) {
    case 'ArrowLeft':
      update(value.value - step);
      break;
    case 'ArrowRight':
      update(value.value + step);
      break;
    case 'Home':
      update(props.min);
      break;
    case 'End':
      update(props.max);
      break;
    case 'Enter':
      update(props.initial);
      break;
    default:
      return;
  }
  event.preventDefault();
  event.stopPropagation();
}
</script>

<template>
  <div
    class="divider"
    role="separator"
    tabindex="0"
    aria-orientation="vertical"
    :aria-label="label || defaultT('documents.resizeSplit')"
    :aria-valuemin="min"
    :aria-valuemax="max"
    :aria-valuenow="Math.round(value)"
    :title="defaultT('documents.resizeSplitHelp')"
    @pointerdown="down"
    @pointermove="move"
    @pointerup="end"
    @pointercancel="end"
    @lostpointercapture="end"
    @dblclick.stop="update(initial)"
    @keydown="key"
  />
</template>

<style scoped>
.divider {
  position: relative;
  z-index: 1;
  flex: 0 0 1px;
  min-width: 1px;
  align-self: stretch;
  cursor: col-resize;
  touch-action: none;
  background: var(--meowv-os-divider);
}
.divider::before {
  content: '';
  position: absolute;
  inset-block: 0;
  left: 50%;
  width: 12px;
  transform: translateX(-50%);
}
.divider:hover {
  background: var(--meowv-os-accent);
}
.divider:focus-visible::before {
  background: var(--meowv-os-focus);
  box-shadow: inset 0 0 0 1px var(--meowv-os-accent);
}
@media (forced-colors: active) {
  .divider:focus-visible::before {
    forced-color-adjust: none;
    background: Highlight;
  }
}
</style>
