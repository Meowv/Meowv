<script setup lang="ts">
import type { WidgetCardProps } from '../contract';
import { MediaWidgetContent } from '@/features/media';
import { useMusicStore } from '@/features/music';

const props = defineProps<WidgetCardProps>();
const music = props.preview ? undefined : useMusicStore();
const emit = defineEmits<{ 'open-app': [windowId: string, payload?: string] }>();
</script>

<template>
  <MediaWidgetContent
    source="music"
    :size="size"
    :variant="item.widgetConfig?.widgetType === 'music' ? item.widgetConfig.variant : undefined"
    :preview="preview"
    :lyric="size === 'large' ? music?.currentLyric : undefined"
    :t="t"
    @open-app="emit('open-app', 'music')"
    @open-lyrics="emit('open-app', 'music', `lyrics:${Date.now()}`)"
  />
</template>
