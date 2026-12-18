<script setup lang="ts">
import { computed } from 'vue';
import type { Translate } from '@/i18n';
import { UiIcon } from '@/shared/icons';
import type { SidebarState } from './sidebar';

const props = defineProps<{ state: SidebarState; t: Translate; controls: string }>();
const open = computed(() =>
  props.state.narrow ? props.state.drawerOpen : props.state.sidebarOpen,
);
const label = computed(() => props.t(open.value ? 'common.hideSidebar' : 'common.showSidebar'));
</script>

<template>
  <button
    type="button"
    class="sidebar-action"
    :data-sidebar-action="state.app"
    :data-narrow="state.narrow ? '' : undefined"
    :aria-label="label"
    :title="label"
    :aria-expanded="open"
    :aria-controls="controls"
    @click="state.setSidebar(!open)"
  >
    <UiIcon name="layout-sidebar" :size="17" />
  </button>
</template>

<style scoped>
.sidebar-action {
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
  .sidebar-action:hover {
    color: var(--text);
    background: var(--meowv-os-hover);
  }
}
@media (pointer: coarse) {
  .sidebar-action {
    width: var(--control-size-touch);
    height: var(--control-size-touch);
  }
}
.sidebar-action:not([data-narrow]) {
  position: absolute;
  top: 50%;
  /* WindowFrame uses three 12px controls, 8px between them and a 12px slot gap. */
  inset-inline-start: calc(var(--desktop-window-padding) + 3 * 12px + 2 * 8px + 12px);
  transform: translateY(-50%);
  transition:
    background-color var(--duration-fast) var(--ease-out),
    box-shadow var(--duration-fast) var(--ease-out);
}
</style>
