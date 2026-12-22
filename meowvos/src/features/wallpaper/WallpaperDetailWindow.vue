<script setup lang="ts">
import { defaultT as t } from '@/i18n';
import { vRevealScrollbar } from '@/shared/ui/desktop-window/revealScrollbar';
import { useWallpaperDetail } from './useWallpaperDetail';

const props = defineProps<{ itemId?: string }>();
defineEmits<{ close: [] }>();
const { item, failedVideo, failedImage, videoUrl, coverUrl, title } = useWallpaperDetail(
  () => props.itemId,
);
</script>

<template>
  <div v-reveal-scrollbar class="wallpaper-detail-window desktop-app-scroll" data-wallpaper-detail>
    <div v-if="item" class="wallpaper-detail-content">
      <div class="wallpaper-detail-preview relative overflow-hidden" :data-device="item.deviceType">
        <video
          v-if="videoUrl"
          :src="videoUrl"
          :poster="coverUrl"
          class="wallpaper-detail-media"
          autoplay
          muted
          :disablePictureInPicture="true"
          loop
          playsinline
          @error="failedVideo = true"
        />
        <img
          v-else-if="coverUrl"
          :src="coverUrl"
          :alt="title"
          class="wallpaper-detail-media"
          decoding="async"
          referrerpolicy="no-referrer"
          @error="failedImage = true"
        />
      </div>
    </div>
    <p v-else class="desktop-caption">{{ t('wallpaper.empty') }}</p>
  </div>
</template>

<style scoped>
.wallpaper-detail-window {
  --desktop-control-radius: 8px;
  height: 100%;
  min-height: 0;
}
.wallpaper-detail-content {
  height: 100%;
  min-height: 0;
}
.wallpaper-detail-preview {
  height: 100%;
  min-height: 0;
}
.wallpaper-detail-media {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: contain;
  pointer-events: none;
}
.wallpaper-detail-preview[data-device='desktop'] .wallpaper-detail-media {
  object-fit: cover;
}
</style>
