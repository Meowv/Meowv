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
    :data-panel-edge="open && !detailState.narrow ? '' : undefined"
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
.weather-sidebar-action[aria-expanded='true'] {
  color: var(--text);
  background: var(--meowv-os-selected);
}
@media (hover: hover) {
  .weather-sidebar-action:hover {
    color: var(--text);
    background: var(--meowv-os-focus);
    box-shadow: 0 0 0 1px var(--meowv-os-accent);
  }
}
.weather-sidebar-action:focus-visible {
  outline: 2px solid var(--meowv-os-accent);
  outline-offset: -2px;
}
@media (min-width: 768px) {
  .weather-sidebar-action {
    position: absolute;
    top: 50%;
    /* WindowFrame uses three 12px controls, 8px between them and a 12px slot gap. */
    inset-inline-start: calc(var(--desktop-window-padding) + 3 * 12px + 2 * 8px + 12px);
    transform: translateY(-50%);
    transition:
      inset-inline-start var(--weather-panel-duration) var(--ease-out),
      background-color var(--duration-fast) var(--ease-out),
      box-shadow var(--duration-fast) var(--ease-out);
  }
  .weather-sidebar-action[data-panel-edge] {
    inset-inline-start: calc(var(--weather-sidebar-width) - var(--desktop-window-padding) - 36px);
  }
}
</style>
