import { computed, ref, watch } from 'vue';
import { defaultT as t } from '@/i18n';
import { showToast } from '@/shared/composables/useToast';
import { wallpaperUrlIsAllowed } from '@/domain/wallpaper';
import type { WallpaperItem } from './catalog/types';
import { selectedWallpaper } from './detailSelection';
import { wallpaperTitle } from './labels';
import { catalogSource, useWallpaperStore, wallpaperError } from './runtime/store';

export function useWallpaperDetail(getItemId: () => string | undefined) {
  const wallpaper = useWallpaperStore();
  const failedVideo = ref(false);
  const failedImage = ref(false);
  const item = computed<WallpaperItem | null>(() =>
    selectedWallpaper.value && String(selectedWallpaper.value.id) === getItemId()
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
  const title = computed(() => (item.value ? wallpaperTitle(item.value) : ''));
  const isCurrent = computed(() => {
    const { source } = wallpaper.active;
    return source.kind === 'catalog' && source.wallpaperId === item.value?.id;
  });
  const canApply = computed(
    () => !!item.value && !wallpaper.loading && !!catalogSource(item.value),
  );

  async function perform(operation: Promise<boolean>, notify = false): Promise<void> {
    try {
      if ((await operation) && notify)
        showToast(t('wallpaper.applied'), { kind: 'success', key: 'wallpaper' });
    } catch (error) {
      showToast(wallpaperError(error), { kind: 'error', key: 'wallpaper' });
    }
  }

  function apply(): Promise<void> | undefined {
    return item.value ? perform(wallpaper.applyCatalog(item.value, true), true) : undefined;
  }

  function toggleFavorite(): Promise<void> | undefined {
    return item.value ? perform(wallpaper.toggleFavorite(item.value)) : undefined;
  }

  return {
    item,
    failedVideo,
    failedImage,
    favoriteIds,
    videoUrl,
    coverUrl,
    title,
    isCurrent,
    canApply,
    apply,
    toggleFavorite,
  };
}
