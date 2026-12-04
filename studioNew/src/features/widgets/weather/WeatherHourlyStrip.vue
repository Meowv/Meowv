<script setup lang="ts">
import type { WeatherHourly, WeatherLocation } from '@/core/api/types';
import type { Translate } from '@/i18n';
import { WeatherIcon, weatherIconFromCode } from '@/shared/icons';
import { degrees, forecastHour } from './forecastDisplay';

defineProps<{ hours: readonly WeatherHourly[]; location?: WeatherLocation; t: Translate }>();
</script>

<template>
  <ol
    v-if="hours.length"
    class="weather-hours"
    :aria-label="t('widget.weather.hourly')"
    data-weather-hours
  >
    <li v-for="hour in hours" :key="hour.time" class="weather-hour">
      <span>{{ t('widget.weather.hour', { hour: forecastHour(hour.time, location) }) }}</span>
      <WeatherIcon :name="weatherIconFromCode(hour.weatherCode, hour.isDay)" size="1.35em" />
      <strong>{{ degrees(hour.temperature) }}</strong>
    </li>
  </ol>
  <p v-else class="weather-empty">{{ t('widget.weather.noHourly') }}</p>
</template>

<style scoped>
.weather-hours {
  display: grid;
  grid-template-columns: repeat(6, minmax(0, 1fr));
  text-align: center;
}
.weather-hour {
  display: grid;
  justify-items: center;
  gap: 0.2em;
  font-size: 0.9em;
  min-width: 0;
}
.weather-hour span,
.weather-empty {
  color: rgb(255 255 255 / 78%);
}
.weather-hour span {
  white-space: nowrap;
}
.weather-empty {
  font-size: 0.9em;
  text-align: center;
}
</style>
