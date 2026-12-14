<script setup lang="ts">
import { computed } from 'vue';
import type { Translate } from '@/i18n';
import { UiIcon } from '@/shared/icons';
import { mediaSidebarState, type MediaSidebarApp } from '../sidebarState';

const props = defineProps<{ app: MediaSidebarApp; t: Translate }>();
const state = mediaSidebarState(props.app);
const open = computed(() => (state.narrow ? state.drawerOpen : state.sidebarOpen));
const label = computed(() => props.t(open.value ? 'media.hideSidebar' : 'media.showSidebar'));
</script>

<template>
  <button
    type="button"
    class="media-sidebar-action"
    :data-media-sidebar-action="app"
    :data-narrow="state.narrow ? '' : undefined"
    :data-panel-edge="open && !state.narrow ? '' : undefined"
    :aria-label="label"
    :title="label"
    :aria-expanded="open"
    :aria-controls="`${app}-app-sidebar`"
    @click="state.setSidebar(!open)"
  >
    <UiIcon name="layout-sidebar" :size="17" />
  </button>
</template>

<style scoped>
.media-sidebar-action {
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
.media-sidebar-action[aria-expanded='true'] {
  color: var(--text);
  background: var(--meowv-os-selected);
}
@media (hover: hover) {
  .media-sidebar-action:hover {
    color: var(--text);
    background: var(--meowv-os-focus);
    box-shadow: 0 0 0 1px var(--meowv-os-accent);
  }
}
.media-sidebar-action:not([data-narrow]) {
  position: absolute;
  top: 50%;
  /* WindowFrame uses three 12px controls, 8px between them and a 12px slot gap. */
  inset-inline-start: calc(var(--desktop-window-padding) + 3 * 12px + 2 * 8px + 12px);
  transform: translateY(-50%);
  transition:
    inset-inline-start var(--media-panel-duration) var(--ease-out),
    background-color var(--duration-fast) var(--ease-out),
    box-shadow var(--duration-fast) var(--ease-out);
}
.media-sidebar-action[data-panel-edge] {
  inset-inline-start: calc(var(--media-sidebar-width) - var(--desktop-window-padding) - 36px);
}
</style>
