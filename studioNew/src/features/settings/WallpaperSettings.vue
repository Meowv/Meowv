<script setup lang="ts">
import { useWallpaperStore, WallpaperSurface, wallpaperError } from '@/features/wallpaper';
import type { Translate } from '@/i18n';
import { showToast } from '@/shared/composables/useToast';

const { t } = defineProps<{ t: Translate }>();
const emit = defineEmits<{ openWallpaper: [] }>();
const wallpaper = useWallpaperStore();

function reset(): void {
  void wallpaper.resetToDaily().then(saved => {
    if (saved) showToast(t('wallpaper.applied'), { kind: 'success', key: 'wallpaper' });
    else showToast(t('wallpaper.resetFailed'), { kind: 'error', key: 'wallpaper' });
  }).catch(error => showToast(wallpaperError(error), { kind: 'error', key: 'wallpaper' }));
}
</script>

<template>
  <section class="space-y-4" data-wallpaper-settings>
    <div class="relative aspect-video overflow-hidden rounded-xl">
      <WallpaperSurface
        :profile="wallpaper.active"
        :scope="wallpaper.storage"
        :scope-version="wallpaper.scopeVersion"
      />
    </div>
    <div class="flex flex-wrap items-center justify-end gap-2">
      <button
        v-if="wallpaper.state.config.desktop.manager === 'app'"
        type="button"
        class="desktop-app-button"
        @click="reset"
      >
        {{ t('wallpaper.resetToDaily') }}
      </button>
      <button type="button" class="desktop-app-button" @click="emit('openWallpaper')">
        {{ t('wallpaper.openApp') }}
      </button>
    </div>
    <p v-if="wallpaper.unavailable" class="desktop-caption" role="status">
      {{ t('wallpaper.unavailable') }}
    </p>
    <p v-if="wallpaper.loading" class="desktop-caption" role="status">
      {{ t('wallpaper.loading') }}
    </p>
  </section>
</template>
