<script setup lang="ts">
import { computed, ref } from 'vue';
import {
  isWeatherWidgetType,
  type WeatherLocationOption,
  type WidgetConfig,
  type WeatherWidgetType,
} from '@/domain/widget';
import type { WidgetDetailProps } from '../contract';
import WeatherLocationPicker from './WeatherLocationPicker.vue';
import WeatherWidget from './WeatherWidget.vue';

const props = defineProps<WidgetDetailProps>();
// undefined follows the widget, null switches the app back to automatic location.
const location = ref<WeatherLocationOption | null>();
const language = computed(() => (props.language === 'zh' ? 'zh' : 'en'));
const inherited = computed(() => {
  const config = props.item.widgetConfig;
  return config && isWeatherWidgetType(config.widgetType)
    ? (config as WidgetConfig<WeatherWidgetType>)
    : undefined;
});
const selected = computed(() =>
  location.value === undefined ? inherited.value?.location : (location.value ?? undefined),
);
const config = computed<WidgetConfig<WeatherWidgetType> | undefined>(() => {
  if (location.value === undefined) return inherited.value;
  return location.value
    ? {
        widgetType: 'weather',
        locationMode: 'manual',
        location: location.value,
        unit: inherited.value?.unit,
      }
    : { widgetType: 'weather', locationMode: 'auto', unit: inherited.value?.unit };
});
</script>

<template>
  <div class="weather-app">
    <WeatherLocationPicker
      :selected="selected"
      :initial-query="selected?.name ?? (location === undefined ? inherited?.city : '') ?? ''"
      :language="language"
      :t="t"
      @select="location = $event ?? null"
    />
    <div class="weather-app-report">
      <WeatherWidget size="xlarge" :config="config" :language="language" :t="t" />
    </div>
  </div>
</template>

<style scoped>
.weather-app {
  display: grid;
  grid-template-rows: auto minmax(0, 1fr);
  gap: 12px;
  height: 100%;
  padding: 16px;
}
.weather-app-report {
  min-height: 0;
  overflow: auto;
  border-radius: 16px;
}
.weather-app-report > * {
  min-height: 330px;
}
</style>
