<script setup lang="ts">
import type { Translate } from '@/i18n';
import { UiIcon } from '@/shared/icons';
import type { ClockAppState } from './clockAppState';

defineOptions({ inheritAttrs: false });

const props = defineProps<{ t: Translate; detailState: ClockAppState }>();
</script>

<template>
  <button
    v-if="detailState.canAddCity"
    type="button"
    class="clock-add-action"
    :aria-label="t('clockApp.addCity')"
    :title="t('clockApp.addCity')"
    :disabled="detailState.pickerOpen"
    data-no-drag
    data-clock-add-action
    @click.stop="detailState.pickerOpen = true"
  >
    <UiIcon name="add" :size="17" />
  </button>
</template>

<style scoped>
.clock-add-action {
  display: grid;
  flex: none;
  place-items: center;
  width: var(--control-size-compact);
  height: var(--control-size-compact);
  border: 0;
  border-radius: var(--radius-control-compact);
  color: var(--text-secondary);
  background: transparent;
  transition:
    background-color var(--duration-fast) var(--ease-out),
    color var(--duration-fast) var(--ease-out);
}
@media (hover: hover) {
  .clock-add-action:hover:not(:disabled) {
    color: var(--text);
    background: var(--meowv-os-hover);
  }
}
.clock-add-action:disabled {
  opacity: 0.45;
}
@media (pointer: coarse) {
  .clock-add-action {
    width: var(--control-size-touch);
    height: var(--control-size-touch);
  }
}
</style>
