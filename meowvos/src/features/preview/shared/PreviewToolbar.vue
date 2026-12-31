<script setup lang="ts">
import { isPopupEscape } from '@/shared/windows/popupFocus';
import { onBeforeUnmount, onMounted, onUpdated, ref, useSlots } from 'vue';
import { defaultT as t } from '@/i18n';
import { UiIcon } from '@/shared/icons';
const slots = useSlots();
const root = ref<HTMLElement>();
const expanded = ref(false);
const collapsed = ref(false);
const trigger = ref<HTMLButtonElement>();
let observer: ResizeObserver | undefined;
let timer: ReturnType<typeof setTimeout> | undefined;
function collapse() {
  expanded.value = false;
}
defineExpose({ collapse });
function measure() {
  const el = root.value;
  if (!el || !slots.more) return;
  const available = el.clientWidth;
  if (!available) {
    collapsed.value = false;
    el.removeAttribute('data-collapsed');
    return;
  }
  // 临时按单行内容宽度测量，只有确实放不下时才把次要工具收进“更多”。
  el.dataset.measuring = '';
  el.removeAttribute('data-collapsed');
  const needed = el.scrollWidth;
  delete el.dataset.measuring;
  const next = needed > available + 1;
  collapsed.value = next;
  if (!next && expanded.value) expanded.value = false;
  el.toggleAttribute('data-collapsed', next);
}
function scheduleMeasure() {
  if (timer !== undefined) return;
  timer = setTimeout(() => {
    timer = undefined;
    measure();
  }, 0);
}
onMounted(() => {
  measure();
  if (typeof ResizeObserver !== 'undefined' && root.value) {
    observer = new ResizeObserver(scheduleMeasure);
    observer.observe(root.value);
  }
});
onUpdated(measure);
onBeforeUnmount(() => {
  observer?.disconnect();
  if (timer !== undefined) clearTimeout(timer);
});
function escape(event: KeyboardEvent) {
  if (!expanded.value || !trigger.value?.getClientRects().length || !isPopupEscape(event)) return;
  event.preventDefault();
  event.stopPropagation();
  collapse();
  trigger.value?.focus();
}
</script>
<template>
  <div
    ref="root"
    class="preview-tools"
    :data-collapsed="collapsed ? '' : undefined"
    @keydown.esc="escape"
    role="group"
    :aria-label="t('preview.tools')"
  >
    <slot />
    <template v-if="$slots.more">
      <button
        type="button"
        class="more"
        ref="trigger"
        :aria-label="t('preview.more')"
        :title="t('preview.more')"
        :aria-expanded="expanded"
        @click="expanded = !expanded"
      >
        <UiIcon name="more" :size="18" />
      </button>
      <div class="secondary" :class="{ expanded }"><slot name="more" /></div>
    </template>
  </div>
</template>
<style scoped>
.preview-tools {
  display: flex;
  align-items: center;
  justify-content: flex-start;
  gap: 6px;
  flex-wrap: wrap;
  flex: none;
  padding: 4px 8px;
  font-size: var(--text-control-size);
  font-variant-numeric: tabular-nums;
  color: var(--text);
}
.preview-tools :slotted(button) {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  min-height: 28px;
  padding: 3px 8px;
  border: 1px solid transparent;
  border-radius: var(--radius-control);
  background-color: transparent;
  color: var(--text);
  font-size: var(--text-control-size);
  line-height: 1.2;
  white-space: nowrap;
}
.preview-tools :slotted(button:hover:not(:disabled)) {
  background-color: var(--meowv-os-hover);
}
.preview-tools :slotted(button[aria-pressed='true']) {
  background-color: var(--meowv-os-selected);
  border-color: transparent;
}
.preview-tools :slotted(button:disabled) {
  opacity: 0.45;
}
.preview-tools :slotted(input[type='search']) {
  min-height: 28px;
  padding: 2px 7px;
  border: 1px solid transparent;
  border-radius: var(--radius-control);
  background: var(--meowv-os-hover);
  color: var(--text);
  font-size: var(--text-control-size);
}
.preview-tools :slotted(select) {
  appearance: none;
  min-height: 28px;
  padding: 3px 24px 3px 9px;
  border: 1px solid transparent;
  border-radius: var(--radius-control);
  background-color: transparent;
  background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23808a9c' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E");
  background-repeat: no-repeat;
  background-position: right 7px center;
  background-size: 12px;
  color: var(--text);
  font-size: var(--text-control-size);
  line-height: 1.2;
  cursor: pointer;
}
.preview-tools :slotted(select:hover) {
  background-color: var(--meowv-os-hover);
}
.preview-tools :slotted(select:focus-visible) {
  background-color: var(--meowv-os-focus);
}
.preview-tools :slotted(input[type='search']) {
  width: 9em;
  min-width: 0;
}
.preview-tools label {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  white-space: nowrap;
}
.preview-tools .more {
  display: none;
  align-items: center;
  justify-content: center;
  flex: none;
  width: 32px;
  min-height: 28px;
  padding: 3px;
  border: 1px solid transparent;
  border-radius: var(--radius-control);
  color: var(--text-secondary);
}
.preview-tools .more:hover {
  background: var(--meowv-os-hover);
  color: var(--text);
}
.preview-tools .more[aria-expanded='true'] {
  background: var(--meowv-os-selected);
  color: var(--text);
}
.secondary {
  display: contents;
}
.preview-tools[data-measuring] {
  width: max-content;
  flex-wrap: nowrap;
}
.preview-tools[data-collapsed] .more {
  display: inline-flex;
}
.preview-tools[data-collapsed] .secondary {
  display: none;
}
.preview-tools[data-collapsed] .secondary.expanded {
  display: contents;
}
@media (pointer: coarse) {
  .preview-tools :slotted(button),
  .preview-tools :slotted(select) {
    min-height: 44px;
  }
}
</style>
