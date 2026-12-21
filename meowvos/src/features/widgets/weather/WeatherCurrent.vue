<script setup lang="ts">
import { computed } from 'vue';
import type { WeatherPayload } from '@/core/api/types';
import type { Translate } from '@/i18n';
import type { WeatherIconName } from '@/shared/icons/types';
import { UiIcon, WeatherIcon } from '@/shared/icons';
import { degrees } from './forecastDisplay';

const props = defineProps<{
  data: WeatherPayload;
  icon: WeatherIconName;
  unit: WeatherPayload['unit'];
  mode: 'daily' | 'details' | 'small' | 'medium' | 'large' | 'tall' | 'xlarge';
  t: Translate;
}>();
const range = computed(() =>
  props.t('widget.weather.highLow', {
    high: degrees(props.data.high, props.unit),
    low: degrees(props.data.low, props.unit),
  }),
);
const feelsLike = computed(
  () => ['medium', 'large', 'xlarge'].includes(props.mode) && props.data.feelsLike != null,
);
</script>

<template>
  <header class="weather-current" :class="`weather-current-${mode}`">
    <div class="weather-location" :title="data.city">
      <span>{{ data.city }}</span>
      <UiIcon
        v-if="data.location?.source === 'ip'"
        name="current-location"
        :size="12"
        :aria-label="t('widget.weather.located')"
        :title="t('widget.weather.located')"
      />
    </div>
    <template v-if="mode === 'daily'">
      <span class="weather-current-caption">{{ t('widget.weather.forecast') }}</span>
    </template>
    <template v-else-if="mode === 'details'">
      <div class="weather-current-details-temp">
        <WeatherIcon :name="icon" size="var(--weather-forecast-icon)" />
        <strong>{{ degrees(data.temperature, unit, true) }}</strong>
      </div>
    </template>
    <template v-else>
      <div class="weather-main">
        <p
          class="weather-temperature"
          :class="{ 'weather-temperature-long': degrees(data.temperature, unit).length > 3 }"
        >
          {{ degrees(data.temperature, unit, true) }}
        </p>
        <p v-if="feelsLike" class="weather-feels-like">
          {{ t('widget.weather.feelValue', { temperature: degrees(data.feelsLike, unit) }) }}
        </p>
      </div>
      <div class="weather-summary">
        <div class="weather-condition" :title="data.condition">
          <WeatherIcon :name="icon" size="var(--weather-main-icon)" />
          <span>{{ data.condition }}</span>
        </div>
        <p v-if="data.low != null || data.high != null" class="weather-range" :title="range">
          <span>{{
            t('widget.weather.highValue', { temperature: degrees(data.high, unit) })
          }}</span>
          {{ ' ' }}
          <span>{{ t('widget.weather.lowValue', { temperature: degrees(data.low, unit) }) }}</span>
        </p>
      </div>
    </template>
  </header>
</template>

<style scoped>
.weather-current {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, auto);
  grid-template-areas: 'place place' 'main summary';
  align-items: end;
  column-gap: 0.45em;
  row-gap: clamp(2px, 1.8cqmin, 5px);
  min-width: 0;
}
.weather-location {
  grid-area: place;
  display: flex;
  align-items: center;
  gap: 0.3em;
  font-size: var(--weather-city-size);
  font-weight: var(--font-weight-semibold);
  min-width: 0;
}
.weather-location span,
.weather-condition span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.weather-location svg {
  flex: none;
}
.weather-main {
  grid-area: main;
  min-width: 0;
}
.weather-temperature {
  font-variant-numeric: tabular-nums;
  font-size: calc(var(--weather-temp-size) * 0.93);
  font-weight: var(--font-weight-medium);
  line-height: 1;
  white-space: nowrap;
}
.weather-temperature-long {
  font-size: calc(var(--weather-temp-size) * 0.72);
}

.weather-feels-like,
.weather-range,
.weather-current-caption {
  color: var(--weather-secondary);
  font-size: 0.9em;
}
.weather-range {
  white-space: nowrap;
}
.weather-summary {
  display: grid;
  justify-items: end;
  grid-area: summary;
  min-width: 0;
}
.weather-condition {
  display: grid;
  justify-items: end;
  align-items: center;
  max-width: 100%;
}
.weather-condition span {
  max-width: 100%;
  font-weight: 500;
}
.weather-current-medium {
  flex: 1;
  grid-template-areas: 'place place' 'main summary' 'range range';
  grid-template-rows: auto minmax(min-content, 1fr) auto;
  align-items: center;
  row-gap: clamp(3px, 3cqh, 7px);
}
.weather-current-medium .weather-summary {
  display: contents;
}
.weather-current-medium .weather-range {
  grid-area: range;
  display: flex;
  column-gap: 0.8em;
}
.weather-current-medium .weather-condition {
  grid-area: summary;
  row-gap: clamp(2px, 2cqh, 5px);
}
.weather-current-medium .weather-feels-like {
  margin-top: clamp(2px, 2cqh, 5px);
}
.weather-current-large {
  grid-template-areas: 'place summary' 'main range';
  align-items: center;
}
.weather-current-large .weather-summary {
  display: contents;
}
.weather-current-large .weather-condition {
  grid-area: summary;
}
.weather-current-large .weather-range {
  grid-area: range;
  justify-self: end;
}
.weather-current-small {
  grid-template-areas: 'place summary' 'main summary';
}
.weather-current:is(
    .weather-current-small,
    .weather-current-large,
    .weather-current-xlarge,
    .weather-current-tall
  )
  .weather-condition {
  grid-template-columns: auto minmax(0, auto);
  gap: 0.2em;
}
.weather-current:is(.weather-current-large, .weather-current-xlarge) .weather-main {
  display: flex;
  align-items: baseline;
  gap: 0.65em;
}
.weather-current:is(.weather-current-daily, .weather-current-details) {
  grid-template-areas: 'place extra';
  align-items: center;
}
@container (max-width: 137px) {
  .weather-current:is(.weather-current-small, .weather-current-tall) .weather-range span {
    display: block;
    text-align: end;
  }
}
.weather-current-details-temp {
  display: flex;
  align-items: center;
  gap: 0.3em;
}
</style>
