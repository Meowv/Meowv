<script setup lang="ts">
import { computed, watch } from 'vue';
import type { WidgetCardProps } from '../contract';
import { MediaWidgetContent } from '@/features/media';
import { useMusicStore } from '@/features/music';

const props = defineProps<WidgetCardProps>();
const music = props.preview ? undefined : useMusicStore();
const daily = computed(
  () =>
    props.size === 'medium' &&
    props.item.widgetConfig?.widgetType === 'music' &&
    props.item.widgetConfig.variant === 'daily',
);
watch(
  daily,
  (enabled, _, cleanup) => {
    if (enabled && music) cleanup(music.observeDaily());
  },
  { immediate: true },
);
const recommendation = computed(() => {
  if (!daily.value) return;
  const track = music?.dailyTrack;
  return {
    track: track && {
      title: track.title,
      subtitle: track.artists.join(' / '),
      artwork: track.coverUrl ?? undefined,
    },
    active: music?.dailyActive,
    loading: music?.recommend.loading,
    error: music?.recommend.error,
  };
});
function open() {
  if (music && daily.value) music.dailyRequested = true;
  emit('open-app', 'music');
}
const emit = defineEmits<{ 'open-app': [windowId: string] }>();
</script>

<template>
  <MediaWidgetContent
    source="music"
    :size="size"
    :daily="recommendation"
    :preview="preview"
    @daily-toggle="music?.toggleDaily()"
    :t="t"
    @open-app="open"
  />
</template>
