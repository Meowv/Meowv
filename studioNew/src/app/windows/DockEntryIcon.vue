<script setup lang="ts">
import type { IconSource } from '@/shared/site-icons/icons';
import { useSiteIcon } from '@/shared/site-icons/useSiteIcon';
import { StudioIcon } from '@/shared/icons';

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
    class="h-[86%] w-[86%] object-contain drop-shadow-sm"
    alt=""
    draggable="false"
    @error="onImageError"
  />
  <StudioIcon
    v-else-if="icon.kind === 'icon'"
    :name="icon.icon ?? 'app-default'"
    size="86%"
  />
  <span v-else class="text-lg font-semibold leading-none text-white/90">{{ icon.text }}</span>
</template>
