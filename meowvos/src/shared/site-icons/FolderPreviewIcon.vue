<script setup lang="ts">
import type { IconSource } from './icons';
import SiteIcon from './SiteIcon.vue';

defineProps<{ item: IconSource; faviconBaseUrl: string; compact?: boolean }>();
</script>

<template>
  <SiteIcon
    :item="item"
    :favicon-base-url="faviconBaseUrl"
    appearance="folder"
    :compact="compact"
    class="folder-preview-cell"
    :class="{ 'folder-preview-cell--compact': compact }"
  />
</template>
