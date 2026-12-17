<script setup lang="ts">
import type { Translate } from '@/i18n';
import SidebarAction from '@/shared/ui/desktop-window/SidebarAction.vue';
import { mediaSidebarState, type MediaSidebarApp } from '../sidebarState';

const props = defineProps<{ app: MediaSidebarApp; t: Translate }>();
const state = mediaSidebarState(props.app);
</script>

<template>
  <SidebarAction
    class="media-sidebar-action"
    :state="state"
    :t="t"
    :controls="`${app}-app-sidebar`"
  />
</template>

<style scoped>
@media (pointer: coarse) {
  .media-sidebar-action[data-narrow] {
    min-width: var(--control-size-touch);
    min-height: var(--control-size-touch);
  }
}
</style>
