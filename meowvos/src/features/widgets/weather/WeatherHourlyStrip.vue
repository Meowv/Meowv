<script setup lang="ts">
import type { WeatherHourly, WeatherPayload } from '@/core/api/types';
import type { Translate } from '@/i18n';
import type { WeatherIconName } from '@/shared/icons/types';
import { WeatherIcon, weatherIconFromCode } from '@/shared/icons';
import { degrees, forecastHour } from './forecastDisplay';

defineProps<{
  hours: readonly WeatherHourly[];
  current?: { temperature: number; icon: WeatherIconName };
  location?: WeatherPayload['location'];
  unit: WeatherPayload['unit'];
  t: Translate;
}>();
</script>

<template>
  <ol
    v-if="current || hours.length"
    class="weather-hours"
    :aria-label="t('widget.weather.hourly')"
    data-weather-hours
  >
    <li v-if="current" class="weather-hour weather-hour-current">
      <span>{{ t('widget.weather.now') }}</span>
      <WeatherIcon :name="current.icon" size="var(--weather-forecast-icon)" />
      <strong>{{ degrees(current.temperature, unit) }}</strong>
    </li>
    <li v-for="hour in hours" :key="hour.time" class="weather-hour">
      <span>{{ t('widget.weather.hour', { hour: forecastHour(hour.time, location) }) }}</span>
      <WeatherIcon
        :name="weatherIconFromCode(hour.weatherCode, hour.isDay)"
        size="var(--weather-forecast-icon)"
      />
      <strong>{{ degrees(hour.temperature, unit) }}</strong>
      <small v-if="hour.precipitationProbability != null && hour.precipitationProbability >= 30">
        {{ Math.round(hour.precipitationProbability) }}%
      </small>
    </li>
  </ol>
  <p v-else class="weather-empty">{{ t('widget.weather.noHourly') }}</p>
</template>

<style scoped>
.weather-hours {
  display: grid;
  grid-auto-flow: column;
  grid-auto-columns: minmax(0, 1fr);
  text-align: center;
  padding-block-start: var(--weather-section-gap);
  border-top: 1px solid var(--weather-divider);
}
.weather-hour {
  display: grid;
  grid-template-rows: auto auto auto 1.1em;
  justify-items: center;
  gap: 0.1em;
  font-size: 0.91em;
  line-height: 1.18;
  min-width: 0;
  white-space: nowrap;
}
.weather-hour span,
.weather-empty {
  color: var(--weather-secondary);
}
.weather-hour-current span {
  color: var(--weather-text);
  font-weight: 600;
}
.weather-hour small {
  color: var(--weather-probability);
  font-size: 0.86em;
}
.weather-empty {
  font-size: 0.9em;
  text-align: center;
}
</style>
