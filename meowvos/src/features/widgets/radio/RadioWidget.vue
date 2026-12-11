<script setup lang="ts">
import type { WidgetCardProps } from '../contract';
import { MediaWidgetContent } from '@/features/media';
import { useRadioStore } from '@/features/radio';

const props = defineProps<WidgetCardProps>();
if (!props.preview) useRadioStore();
const emit = defineEmits<{ 'open-app': [windowId: string] }>();
</script>

<template>
  <MediaWidgetContent
    source="radio"
    :size="size"
    :variant="item.widgetConfig?.widgetType === 'radio' ? item.widgetConfig.variant : undefined"
    :preview="preview"
    :t="t"
    @open-app="emit('open-app', 'radio')"
  />
</template>
