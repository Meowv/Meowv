<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { defaultT as t } from '@/i18n';
import { showToast } from '@/shared/composables/useToast';
import { vRevealScrollbar } from '@/shared/ui/desktop-window/revealScrollbar';
import { wallpaperUrlIsAllowed } from '@/domain/wallpaper';
import { selectedWallpaper } from './detailSelection';
import type { WallpaperItem } from './catalog/types';
import { catalogSource, useWallpaperStore, wallpaperError } from './runtime/store';

const props = defineProps<{ itemId?: string }>();
defineEmits<{ close: [] }>();
const wallpaper = useWallpaperStore();
const failedVideo = ref(false);
const failedImage = ref(false);
const item = computed<WallpaperItem | null>(() =>
  selectedWallpaper.value && String(selectedWallpaper.value.id) === props.itemId
    ? selectedWallpaper.value
    : null,
);
watch(item, () => {
  failedVideo.value = false;
  failedImage.value = false;
});
const favoriteIds = computed(() => new Set(wallpaper.state.favorites.map((value) => value.id)));
const videoUrl = computed(() => {
  const url = item.value?.previewVideoUrl;
  return url && wallpaperUrlIsAllowed(url) && !failedVideo.value ? url : undefined;
});
const coverUrl = computed(() => {
  const url = item.value?.coverUrl;
  return url && wallpaperUrlIsAllowed(url) && !failedImage.value ? url : undefined;
});
const title = computed(() => item.value?.title || t('wallpaper.unnamed', { id: item.value?.id ?? 0 }));
/** 当前桌面正在使用这张壁纸时，应用按钮需要标记为当前项。 */
const isCurrent = computed(() => {
  const desktop = wallpaper.state.config.desktop;
  if (desktop.manager !== 'app') return false;
  const current = desktop.app.current;
  return current?.kind === 'catalog' && current.wallpaperId === item.value?.id;
});

async function perform(operation: Promise<boolean>, notify = false): Promise<void> {
  try {
    if (await operation && notify)
      showToast(t('wallpaper.applied'), { kind: 'success', key: 'wallpaper' });
  } catch (error) {
    showToast(wallpaperError(error), { kind: 'error', key: 'wallpaper' });
  }
}
</script>

<template>
  <div v-reveal-scrollbar class="wallpaper-detail-window desktop-app-scroll" data-wallpaper-detail>
    <div v-if="item" class="wallpaper-detail-content">
      <div class="wallpaper-detail-preview relative overflow-hidden rounded-xl" :data-device="item.deviceType">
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
      <div class="flex flex-wrap items-center justify-end gap-2">
        <button
          type="button"
          class="desktop-app-button"
          :aria-current="isCurrent ? 'true' : undefined"
          :disabled="wallpaper.loading || !catalogSource(item)"
          @click="perform(wallpaper.applyCatalog(item, true), true)"
        >
          {{ t('wallpaper.apply') }}
        </button>
        <button
          type="button"
          class="desktop-app-button"
          :aria-pressed="favoriteIds.has(item.id)"
          @click="perform(wallpaper.toggleFavorite(item))"
        >
          {{ t(favoriteIds.has(item.id) ? 'wallpaper.unfavorite' : 'wallpaper.favorite') }}
        </button>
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
  padding: 16px;
}
.wallpaper-detail-content {
  display: flex;
  height: 100%;
  min-height: 0;
  flex-direction: column;
  gap: 16px;
}
.wallpaper-detail-preview {
  flex: 1;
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
