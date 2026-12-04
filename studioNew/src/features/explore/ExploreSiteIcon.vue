<script setup lang="ts">
import SiteIcon from '@/shared/site-icons/SiteIcon.vue';
import type { ExploreSite } from './types';

defineProps<{ site: ExploreSite; faviconBaseUrl: string }>();
</script>

<template>
  <SiteIcon
    :item="{ ...site, type: 'link' }"
    :favicon-base-url="faviconBaseUrl"
    appearance="explore"
  />
</template>
