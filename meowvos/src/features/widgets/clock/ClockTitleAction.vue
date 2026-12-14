<script setup lang="ts">
import { computed } from 'vue';
import type { Translate } from '@/i18n';
import { UiIcon } from '@/shared/icons';
import type { ClockAppState } from './clockAppState';

const props = defineProps<{ t: Translate; detailState: ClockAppState }>();
const open = computed(() => props.detailState.sidebarOpen);
</script>

<template>
  <button
    type="button"
    class="clock-sidebar-action"
    :aria-label="t(open ? 'clockApp.hideCities' : 'clockApp.showCities')"
    :title="t(open ? 'clockApp.hideCities' : 'clockApp.showCities')"
    :aria-expanded="open"
    aria-controls="clock-app-cities"
    @click="detailState.sidebarOpen = !open"
  >
    <UiIcon name="layout-sidebar" :size="17" />
  </button>
</template>

<style scoped>
.clock-sidebar-action {
  display: grid;
  flex: none;
  place-items: center;
  width: 36px;
  height: 36px;
  border: 1px solid var(--meowv-os-divider);
  border-radius: 50%;
  color: var(--text-secondary);
  background: var(--meowv-os-hover);
  transition:
    background-color var(--duration-fast) var(--ease-out),
    box-shadow var(--duration-fast) var(--ease-out);
}
.clock-sidebar-action[aria-expanded='true'] {
  color: var(--text);
  background: var(--meowv-os-selected);
}
@media (hover: hover) {
  .clock-sidebar-action:hover {
    color: var(--text);
    background: var(--meowv-os-focus);
    box-shadow: 0 0 0 1px var(--meowv-os-accent);
  }
}
</style>
