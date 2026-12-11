<script setup lang="ts">
import type { WidgetCardProps } from '../contract';
import { MediaWidgetContent } from '@/features/media';
defineProps<WidgetCardProps>();
const emit = defineEmits<{ 'open-app': [windowId: string] }>();
</script>
<template>
  <MediaWidgetContent
    source="music"
    :size="size"
    :preview="preview"
    :t="t"
    @open-app="emit('open-app', 'music')"
  />
</template>
