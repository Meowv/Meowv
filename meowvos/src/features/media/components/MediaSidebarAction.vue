<script setup lang="ts">
import type { Translate } from '@/i18n';
import SidebarAction from '@/shared/ui/desktop-window/SidebarAction.vue';
import { mediaSidebarState, type MediaSidebarApp } from '../sidebarState';

const props = defineProps<{ app: MediaSidebarApp; t: Translate }>();
const state = mediaSidebarState(props.app);
</script>

<template>
  <SidebarAction :state="state" :t="t" :controls="`${app}-app-sidebar`" />
</template>
