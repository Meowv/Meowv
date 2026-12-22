<script setup lang="ts">
import { computed } from 'vue';
import type { FeatureWindowContext } from '@/contracts/windows';
import { UiIcon } from '@/shared/icons';
import { useWallpaperDetail } from './useWallpaperDetail';

const props = defineProps<{ context: FeatureWindowContext }>();
const { item, favoriteIds, isCurrent, canApply, apply, toggleFavorite } = useWallpaperDetail(
  () => props.context.payloadId,
);
const t = (key: string) => props.context.t(key);
const favorite = computed(() => !!item.value && favoriteIds.value.has(item.value.id));
const favoriteLabel = computed(() =>
  t(favorite.value ? 'wallpaper.unfavorite' : 'wallpaper.favorite'),
);
</script>

<template>
  <div v-if="item" class="wallpaper-detail-actions" data-wallpaper-detail-actions>
    <button
      type="button"
      class="wallpaper-detail-action"
      :aria-label="t('wallpaper.apply')"
      :title="t('wallpaper.apply')"
      :aria-current="isCurrent ? 'true' : undefined"
      :disabled="!canApply"
      data-wallpaper-apply
      @click="apply"
    >
      <UiIcon :name="isCurrent ? 'confirm' : 'desktop'" :size="17" aria-hidden="true" />
    </button>
    <button
      type="button"
      class="wallpaper-detail-action"
      :class="{ 'is-favorite': favorite }"
      :aria-label="favoriteLabel"
      :title="favoriteLabel"
      :aria-pressed="favorite"
      data-wallpaper-favorite-toggle
      @click="toggleFavorite"
    >
      <UiIcon :name="favorite ? 'star-filled' : 'star'" :size="17" aria-hidden="true" />
    </button>
  </div>
</template>

<style scoped>
.wallpaper-detail-actions {
  display: flex;
  align-items: center;
  gap: 2px;
}
.wallpaper-detail-action {
  display: grid;
  flex: none;
  place-items: center;
  width: var(--control-size-compact);
  height: var(--control-size-compact);
  border: 0;
  border-radius: var(--radius-control-compact);
  background: transparent;
  color: var(--text-secondary);
  transition:
    background-color var(--duration-fast) var(--ease-out),
    color var(--duration-fast) var(--ease-out);
}
@media (hover: hover) {
  .wallpaper-detail-action:not(:disabled):hover {
    background: var(--meowv-os-hover);
    color: var(--text);
  }
}
.wallpaper-detail-action:not(:disabled):active {
  background: var(--meowv-os-selected);
}
.wallpaper-detail-action:disabled {
  cursor: default;
  opacity: 0.42;
}
.wallpaper-detail-action[aria-current='true'],
.wallpaper-detail-action.is-favorite {
  color: var(--meowv-os-accent);
}
@media (pointer: coarse) {
  .wallpaper-detail-action {
    width: var(--control-size-touch);
    height: var(--control-size-touch);
  }
}
@media (prefers-reduced-motion: reduce) {
  .wallpaper-detail-action {
    transition: none;
  }
}
</style>
