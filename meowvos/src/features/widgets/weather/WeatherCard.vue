<script setup lang="ts">
import { computed } from 'vue';
import { isWeatherWidgetType, type WeatherWidgetType, type WidgetConfig } from '@/domain/widget';
import type { WidgetCardProps } from '../contract';
import WeatherWidget from './WeatherWidget.vue';
import { previewWeather } from './preview';

const props = defineProps<WidgetCardProps>();
const config = computed(() => {
  const value = props.item.widgetConfig;
  return value && isWeatherWidgetType(value.widgetType)
    ? (value as WidgetConfig<WeatherWidgetType>)
    : undefined;
});
const previewData = computed(() => (props.preview ? previewWeather(props.t) : undefined));
</script>

<template>
  <WeatherWidget
    :size="size"
    :variant="isWeatherWidgetType(item.widgetType) ? item.widgetType : 'weather'"
    :config="config"
    :language="language"
    :preview-data="previewData"
    :t="t"
  />
</template>
