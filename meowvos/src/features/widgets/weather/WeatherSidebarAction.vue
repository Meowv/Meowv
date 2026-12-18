<script setup lang="ts">
import { computed } from 'vue';
import type { Translate } from '@/i18n';
import { UiIcon } from '@/shared/icons';
import type { WeatherAppState } from './weatherAppState';

const props = defineProps<{ t: Translate; detailState: WeatherAppState }>();
const open = computed(() =>
  props.detailState.narrow ? props.detailState.drawerOpen : props.detailState.sidebarOpen,
);
</script>

<template>
  <button
    type="button"
    class="weather-sidebar-action"
    :aria-label="t(open ? 'weatherApp.hideLocations' : 'weatherApp.showLocations')"
    :title="t(open ? 'weatherApp.hideLocations' : 'weatherApp.showLocations')"
    :aria-expanded="open"
    aria-controls="weather-app-locations"
    @click="detailState.setSidebar(!open)"
  >
    <UiIcon name="layout-sidebar" :size="17" />
  </button>
</template>

<style scoped>
.weather-sidebar-action {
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
  .weather-sidebar-action:hover {
    color: var(--text);
    background: var(--meowv-os-hover);
  }
}
@media (pointer: coarse) {
  .weather-sidebar-action {
    width: var(--control-size-touch);
    height: var(--control-size-touch);
  }
}
@media (min-width: 768px) {
  .weather-sidebar-action {
    position: absolute;
    top: 50%;
    /* WindowFrame uses three 12px controls, 8px between them and a 12px slot gap. */
    inset-inline-start: calc(var(--desktop-window-padding) + 3 * 12px + 2 * 8px + 12px);
    transform: translateY(-50%);
    transition:
      background-color var(--duration-fast) var(--ease-out),
      color var(--duration-fast) var(--ease-out);
  }
}
</style>
