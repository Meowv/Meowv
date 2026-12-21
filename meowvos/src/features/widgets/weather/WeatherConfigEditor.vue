<script setup lang="ts">
import { computed, ref, watchEffect } from 'vue';
import type { WeatherLocationOption } from '@/domain/widget';
import { UiIcon } from '@/shared/icons';
import type { WidgetConfigEditorProps } from '../contract';
import { useWeather } from './useWeather';
import { isWeatherLocationOption, weatherLocationMode } from './weatherConfig';
import WeatherLocationPicker from './WeatherLocationPicker.vue';

const props = defineProps<WidgetConfigEditorProps>();
const emit = defineEmits<{
  'update-field': [key: string, value: unknown];
  'save-status': [status: { canSave: boolean; validating: boolean }];
}>();
const mode = computed(() => weatherLocationMode(props.draft));
const selected = computed(() =>
  isWeatherLocationOption(props.draft.location) ? props.draft.location : undefined,
);
const city = computed(() => selected.value?.name ?? String(props.draft.city ?? ''));
const language = computed(() => (props.language === 'zh' ? 'zh' : 'en'));
const validating = ref(false);
const { reading } = useWeather(
  () => ['', language.value],
  () => mode.value === 'auto',
);
const automatic = computed(() => {
  const current = reading.value;
  if (current?.location?.source === 'fallback')
    return props.t('widget.weather.locatingUnavailable');
  if (current?.location?.source === 'ip')
    return props.t('widget.weather.currentLocation', { city: current.city });
  return '';
});
watchEffect(() => {
  emit('save-status', {
    canSave: mode.value === 'auto' || (!!selected.value && !validating.value),
    validating: mode.value === 'manual' && validating.value,
  });
});

function select(location?: WeatherLocationOption) {
  emit('update-field', 'locationMode', 'manual');
  emit('update-field', 'location', location);
  emit('update-field', 'city', location && location.name.length <= 40 ? location.name : '');
}
</script>

<template>
  <div class="weather-settings">
    <div>
      <p class="meowv-os-section-label">{{ t('widget.weather.location') }}</p>
      <div class="weather-setting-group">
        <div role="group" :aria-label="t('widget.weather.location')">
          <button
            type="button"
            class="weather-setting-row"
            :aria-pressed="mode === 'auto'"
            @click="emit('update-field', 'locationMode', 'auto')"
          >
            <UiIcon name="current-location" :size="17" />
            <span>
              {{ t('widget.weather.located') }}
              <small v-if="mode === 'auto' && automatic">{{ automatic }}</small>
            </span>
            <i class="weather-setting-radio" aria-hidden="true" />
          </button>
          <button
            type="button"
            class="weather-setting-row"
            :aria-pressed="mode === 'manual'"
            @click="emit('update-field', 'locationMode', 'manual')"
          >
            <UiIcon name="search" :size="17" />
            <span>{{ t('widget.weather.manualLocation') }}</span>
            <i class="weather-setting-radio" aria-hidden="true" />
          </button>
        </div>
        <WeatherLocationPicker
          v-if="mode === 'manual'"
          :selected="selected"
          :initial-query="city"
          :language="language"
          :t="t"
          @select="select"
          @validating="validating = $event"
        />
      </div>
    </div>
    <div class="weather-setting-row weather-setting-group weather-unit-row">
      <span>{{ t('widget.weather.unit') }}</span>
      <div class="weather-unit-control" role="group" :aria-label="t('widget.weather.unit')">
        <button
          v-for="unit in ['C', 'F'] as const"
          :key="unit"
          type="button"
          :aria-label="t(unit === 'C' ? 'widget.weather.celsius' : 'widget.weather.fahrenheit')"
          :aria-pressed="(draft.unit || 'C') === unit"
          @click="emit('update-field', 'unit', unit)"
        >
          °{{ unit }}
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.weather-settings {
  display: grid;
  gap: 16px;
  font-size: var(--text-control-size);
}
.weather-settings .meowv-os-section-label {
  margin: 0 0 6px 4px;
}
.weather-setting-group {
  border-radius: 11px;
  background: var(--meowv-os-input-bg);
}
.weather-setting-row {
  display: flex;
  width: 100%;
  min-height: 44px;
  align-items: center;
  gap: 9px;
  padding: 6px 12px;
  text-align: start;
}
button.weather-setting-row:hover {
  background: var(--meowv-os-tile);
}
button.weather-setting-row:first-child {
  border-radius: 11px 11px 0 0;
}
button.weather-setting-row + button {
  border-top: 1px solid var(--meowv-os-control);
}
.weather-setting-row > span {
  flex: 1;
}
.weather-setting-row small {
  display: block;
  color: var(--text-secondary);
}
.weather-setting-radio {
  width: 13px;
  height: 13px;
  border: 1px solid var(--text-muted);
  border-radius: 50%;
}
[aria-pressed='true'] .weather-setting-radio {
  border: 4px solid var(--meowv-os-accent);
}
.weather-unit-control {
  display: flex;
  gap: 2px;
  padding: 2px;
  border-radius: 7px;
  background: var(--meowv-os-control);
}
.weather-unit-control button {
  min-width: 36px;
  padding: 3px 7px;
  border-radius: 5px;
  color: var(--text-secondary);
}
.weather-unit-control button[aria-pressed='true'] {
  color: var(--text);
  background: var(--meowv-os-tile);
  font-weight: 600;
}
</style>
