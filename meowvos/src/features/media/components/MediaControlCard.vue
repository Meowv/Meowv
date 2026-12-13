<script setup lang="ts">
import type { ControlSize } from '@/domain/controlCenter';
import type { MediaSource } from '@/domain/media';
import type { Translate } from '@/i18n';
import { useMediaStore } from '../store';
import MediaWidgetContent from './MediaWidgetContent.vue';
import MediaVolume from './MediaVolume.vue';
defineProps<{
  source: MediaSource;
  size: ControlSize;
  t: Translate;
  preview?: boolean;
  openApp?: () => void;
}>();
const media = useMediaStore();
</script>
<template>
  <MediaWidgetContent
    class="media-control"
    :class="'media-control--' + size"
    :size="size === '4x2' ? 'large' : 'medium'"
    :source="source"
    :preview="preview"
    :t="t"
    :interactive-progress="size === '4x2' && source === 'music'"
    @open-app="openApp?.()"
  >
    <template #volume v-if="size === '4x2' && source === 'music'">
      <MediaVolume
        compact
        class="media-control-volume"
        :volume="media.volume"
        :muted="media.muted"
        :t="t"
        @update:volume="!preview && media.setVolume($event)"
        @toggle-mute="!preview && media.toggleMute()"
      />
    </template>
  </MediaWidgetContent>
</template>
<style scoped>
.media-control-volume {
  grid-area: volume;
  min-width: 0;
  gap: 0;
}
.media-control-volume :deep(input) {
  width: 100%;
  min-width: 0;
}
</style>
