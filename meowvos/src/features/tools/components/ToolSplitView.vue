<script setup lang="ts">
import { defaultT } from '@/i18n';
import { ref } from 'vue';
const props = defineProps<{ sync?: boolean; single?: boolean }>();
const root = ref<HTMLElement>(),
  ratio = ref(50);
function resize(value: number) {
  ratio.value = Math.min(78, Math.max(22, value));
}
function drag(e: PointerEvent) {
  const el = e.currentTarget as HTMLElement,
    rect = root.value!.getBoundingClientRect();
  el.setPointerCapture(e.pointerId);
  el.onpointermove = (p) => resize(((p.clientX - rect.left) / rect.width) * 100);
  el.onlostpointercapture = () => {
    el.onpointermove = null;
  };
}
let target: HTMLElement | undefined;
function scroll(e: Event) {
  const el = e.target as HTMLElement;
  if (!props.sync || !el.matches('textarea,.result-box') || target === el) return;
  const other = Array.from(root.value!.querySelectorAll<HTMLElement>('textarea,.result-box')).find(
    (item) => item !== el,
  );
  if (!other) return;
  target = other;
  other.scrollTop =
    (el.scrollTop / Math.max(1, el.scrollHeight - el.clientHeight)) *
    (other.scrollHeight - other.clientHeight);
  other.scrollLeft = el.scrollLeft;
  requestAnimationFrame(() => {
    target = undefined;
  });
}
</script>
<template>
  <div
    ref="root"
    class="split-view"
    :class="{ single }"
    :style="{ '--left': ratio + 'fr', '--right': 100 - ratio + 'fr' }"
    @scroll.capture="scroll"
  >
    <slot />
    <div
      v-if="!single"
      class="separator"
      role="separator"
      tabindex="0"
      :aria-label="defaultT('tools.resizeLeftAndRightPanes')"
      aria-orientation="vertical"
      :aria-valuenow="Math.round(ratio)"
      aria-valuemin="22"
      aria-valuemax="78"
      @pointerdown.prevent="drag"
      @dblclick="resize(50)"
      @keydown.left.prevent="resize(ratio - 4)"
      @keydown.right.prevent="resize(ratio + 4)"
    />
    <slot v-if="!single" name="right" />
  </div>
</template>
<style scoped>
.split-view {
  display: grid;
  grid-template-columns: minmax(0, var(--left)) 12px minmax(0, var(--right));
  grid-template-rows: minmax(0, 1fr);
  min-height: 210px;
  flex: 1;
}
.single {
  grid-template-columns: minmax(0, 1fr);
}
.separator {
  cursor: col-resize;
  touch-action: none;
  display: grid;
  place-items: center;
}
.separator:after {
  content: '';
  width: 3px;
  height: 30px;
  border-radius: 4px;
  background: var(--meowv-os-divider);
}
.separator:hover:after {
  background: var(--accent);
}
@container (max-width:600px) {
  .split-view:not(.single) {
    grid-template-columns: 1fr;
    grid-template-rows: repeat(2, minmax(200px, 1fr));
    gap: 10px;
    min-height: 420px;
  }
  .separator {
    display: none;
  }
}
</style>
