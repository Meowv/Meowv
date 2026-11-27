<script setup lang="ts">
import { useSiteIcon } from '@/features/providers/useSiteIcon';
import type { ExploreSite } from './types';

const props = defineProps<{ site: ExploreSite; faviconBaseUrl: string }>();
const { icon, imageSrc, onImageError } = useSiteIcon(
  () => ({ type: 'link', title: props.site.title, icon: props.site.icon, url: props.site.url }),
  () => props.faviconBaseUrl,
);
</script>

<template>
  <span
    class="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-full bg-white/10 text-[13px] shadow-sm"
  >
    <template v-if="icon.kind === 'glyph'">{{ icon.text }}</template>
    <img
      v-else-if="imageSrc"
      :src="imageSrc"
      :alt="site.title"
      class="h-[18px] w-[18px] object-contain"
      loading="lazy"
      @error="onImageError"
    />
    <span
      v-else
      class="flex h-8 w-8 items-center justify-center text-[13px] font-semibold text-white"
      :style="{ backgroundColor: icon.color }"
      >{{ icon.text }}</span
    >
  </span>
</template>
