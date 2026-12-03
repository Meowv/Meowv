<script setup lang="ts">
import type { WidgetCardProps } from '../contract';
import WeatherWidget from './WeatherWidget.vue';
import { previewWeather } from './preview';

defineProps<WidgetCardProps>();
</script>

<template>
  <WeatherWidget
    :size="size"
    :config="item.widgetConfig?.widgetType === 'weather' ? item.widgetConfig : undefined"
    :language="language"
    :preview-data="preview ? previewWeather(t) : undefined"
    :t="t"
  />
</template>
