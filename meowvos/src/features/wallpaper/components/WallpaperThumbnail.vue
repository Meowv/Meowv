<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { wallpaperUrlIsAllowed, type WallpaperDevice } from '@/domain/wallpaper';
import { UiIcon } from '@/shared/icons';

const props = defineProps<{
  url?: string | null;
  title?: string;
  device?: WallpaperDevice;
  videoUrl?: string | null;
  fit?: 'cover' | 'contain';
  paused?: boolean;
}>();
const failed = ref(false);
const failedVideo = ref(false);
const hovered = ref(false);
const url = computed(() => (props.url && wallpaperUrlIsAllowed(props.url) ? props.url : undefined));
const video = computed(() =>
  props.videoUrl && wallpaperUrlIsAllowed(props.videoUrl) && !failedVideo.value
    ? props.videoUrl
    : undefined,
);
watch(url, () => {
  failed.value = false;
});
watch(
  () => props.videoUrl,
  () => {
    failedVideo.value = false;
  },
);
</script>

<template>
  <span
    class="wallpaper-thumbnail"
    :data-device="device"
    :data-fit="fit ?? 'cover'"
    @mouseenter="hovered = true"
    @mouseleave="hovered = false"
  >
    <video
      v-if="video && hovered && !paused"
      :src="video"
      :poster="url"
      class="wallpaper-thumbnail-video"
      muted
      loop
      playsinline
      autoplay
      controlsList="nodownload nopictureinpicture"
      :disablePictureInPicture="true"
      @error="failedVideo = true"
    />
    <img
      v-else-if="url && !failed"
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
  background: var(--meowv-os-control);
  color: var(--text-muted);
}
.wallpaper-thumbnail[data-device='mobile'] {
  aspect-ratio: 3 / 4;
}
.wallpaper-thumbnail img,
.wallpaper-thumbnail-video {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.wallpaper-thumbnail[data-fit='contain'] img,
.wallpaper-thumbnail[data-fit='contain'] .wallpaper-thumbnail-video {
  object-fit: contain;
}
.wallpaper-thumbnail-video {
  pointer-events: none;
}
</style>
