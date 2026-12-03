<script setup lang="ts">
import type { IconSource } from '@/shared/site-icons/icons';
import { useSiteIcon } from '@/shared/site-icons/useSiteIcon';

const props = defineProps<{ item: IconSource; faviconBaseUrl: string }>();
const { icon, imageSrc, onImageError } = useSiteIcon(
  () => props.item,
  () => props.faviconBaseUrl,
);
</script>

<template>
  <img
    v-if="imageSrc"
    :src="imageSrc"
    class="size-7 object-contain"
    alt=""
    draggable="false"
    @error="onImageError"
  />
  <span v-else class="text-lg font-semibold leading-none text-white/90">{{ icon.text }}</span>
</template>
