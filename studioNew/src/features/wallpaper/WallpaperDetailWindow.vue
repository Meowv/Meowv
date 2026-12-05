<script setup lang="ts">
import { computed, ref } from 'vue';
import { defaultT as t } from '@/i18n';
import { UiIcon } from '@/shared/icons';
import { showToast } from '@/shared/composables/useToast';
import { wallpaperUrlIsAllowed } from '@/domain/wallpaper';
import { selectedWallpaper } from './detailSelection';
import type { WallpaperItem } from './catalog/types';
import WallpaperThumbnail from './components/WallpaperThumbnail.vue';
import { catalogSource, useWallpaperStore, wallpaperError } from './runtime/store';

const props = defineProps<{ itemId?: string }>();
const emit = defineEmits<{ close: [] }>();
const wallpaper = useWallpaperStore();
const failedVideo = ref(false);
const item = computed<WallpaperItem | null>(() =>
  selectedWallpaper.value && String(selectedWallpaper.value.id) === props.itemId
    ? selectedWallpaper.value
    : null,
);
const favoriteIds = computed(() => new Set(wallpaper.state.favorites.map((value) => value.id)));
const videoUrl = computed(() => {
  const url = item.value?.previewVideoUrl;
  return url && wallpaperUrlIsAllowed(url) && !failedVideo.value ? url : undefined;
});
const title = computed(() => item.value?.title || t('wallpaper.unnamed', { id: item.value?.id ?? 0 }));
const details = computed(() =>
  [item.value?.author, item.value?.width && item.value?.height
    ? item.value.width + ' × ' + item.value.height
    : '']
    .filter(Boolean)
    .join(' · '),
);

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
    <template v-if="item">
      <div class="flex items-center justify-between gap-3">
        <h2 class="desktop-content-title min-w-0 truncate">{{ title }}</h2>
        <button
          type="button"
          class="desktop-app-button desktop-app-button--icon"
          :aria-label="t('common.close')"
          @click="emit('close')"
        >
          <UiIcon name="close" :size="18" />
        </button>
      </div>
      <video
        v-if="videoUrl"
        :src="videoUrl"
        :poster="wallpaperUrlIsAllowed(item.coverUrl ?? '') ? item.coverUrl ?? undefined : undefined"
        class="wallpaper-detail-media"
        autoplay
        muted
        controls
        controlsList="nodownload nopictureinpicture"
        :disablePictureInPicture="true"
        loop
        playsinline
        @error="failedVideo = true"
      />
      <WallpaperThumbnail v-else :url="item.coverUrl" :title="title" class="wallpaper-detail-media" />
      <p v-if="details" class="desktop-caption">{{ details }}</p>
      <div class="flex flex-wrap items-center gap-2">
        <button
          type="button"
          class="studio-primary-button"
          :disabled="wallpaper.loading || !catalogSource(item)"
          @click="perform(wallpaper.applyCatalog(item), true)"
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
        <a
          v-if="catalogSource(item)"
          class="desktop-app-button"
          :href="catalogSource(item)?.url"
          target="_blank"
          rel="noopener noreferrer"
          download
        >{{ t('wallpaper.openMedia') }}</a>
      </div>
    </template>
    <p v-else class="desktop-caption">{{ t('wallpaper.empty') }}</p>
  </div>
</template>

<style scoped>
.wallpaper-detail-window {
  display: grid;
  align-content: start;
  gap: 12px;
  height: 100%;
  min-height: 0;
  padding: 16px;
}
.wallpaper-detail-media {
  width: 100%;
  max-height: 100%;
  min-height: 0;
  border-radius: 10px;
  object-fit: contain;
  background: #182b49;
}
</style>
