<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { wallpaperUrlIsAllowed, type WallpaperDevice } from '@/domain/wallpaper';
import { UiIcon } from '@/shared/icons';

const props = defineProps<{ url?: string | null; title?: string; device?: WallpaperDevice }>();
const failed = ref(false);
const url = computed(() => (props.url && wallpaperUrlIsAllowed(props.url) ? props.url : undefined));
watch(url, () => {
  failed.value = false;
});
</script>

<template>
  <span class="wallpaper-thumbnail" :data-device="device">
    <img
      v-if="url && !failed"
      :src="url"
      :alt="title ?? ''"
      loading="lazy"
      decoding="async"
      referrerpolicy="no-referrer"
      @error="failed = true"
    />
    <UiIcon v-else name="image" :size="28" aria-hidden="true" />
  </span>
</template>

<style scoped>
.wallpaper-thumbnail {
  display: grid;
  width: 100%;
  aspect-ratio: 16 / 10;
  place-items: center;
  overflow: hidden;
  background: var(--studio-control);
  color: var(--text-muted);
}
.wallpaper-thumbnail[data-device='mobile'] {
  aspect-ratio: 3 / 4;
}
.wallpaper-thumbnail img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
</style>
