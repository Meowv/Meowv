<script setup lang="ts">
import { computed } from 'vue';
import type { WeatherDaily } from '@/core/api/types';
import { intlLocale, type Translate } from '@/i18n';
import { WeatherIcon, weatherIconFromCode } from '@/shared/icons';
import { degrees } from './forecastDisplay';

const props = defineProps<{
  days: readonly WeatherDaily[];
  language: string;
  bars?: boolean;
  t: Translate;
}>();

const calendar = computed(
  () =>
    new Intl.DateTimeFormat(intlLocale(props.language), {
      weekday: 'short',
      timeZone: 'UTC',
    }),
);
const bounds = computed(() => {
  const temperatures = props.days
    .flatMap(({ low, high }) => [low, high])
    .filter((value): value is number => value != null);
  const min = Math.min(...temperatures);
  return { min, span: Math.max(1, Math.max(...temperatures) - min) };
});

function tempRange(day: WeatherDaily) {
  if (day.low == null || day.high == null || day.high < day.low) return undefined;
  const { min, span } = bounds.value;
  return {
    left: `${((day.low - min) / span) * 100}%`,
    width: `${((day.high - day.low) / span) * 100}%`,
  };
}
</script>

<template>
  <ol
    v-if="days.length"
    class="weather-days"
    :aria-label="t('widget.weather.daily')"
    data-weather-days
  >
    <li
      v-for="day in days"
      :key="day.date"
      class="weather-day"
      :class="{ 'weather-day--bars': bars }"
    >
      <time :datetime="day.date" :title="day.date">{{ calendar.format(new Date(day.date)) }}</time>
      <WeatherIcon :name="weatherIconFromCode(day.weatherCode)" size="1.3em" />
      <span class="weather-low">{{ degrees(day.low) }}</span>
      <span v-if="bars" class="weather-track" aria-hidden="true">
        <i v-if="tempRange(day)" :style="tempRange(day)" />
      </span>
      <strong>{{ degrees(day.high) }}</strong>
    </li>
  </ol>
  <p v-else class="weather-empty">{{ t('widget.weather.noDaily') }}</p>
</template>

<style scoped>
.weather-days {
  display: grid;
  align-content: center;
}
.weather-day {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 1.5em 2.6em 2.6em;
  align-items: center;
  gap: 0.35em;
  min-height: 1.65em;
  border-bottom: 1px solid color-mix(in srgb, currentColor 14%, transparent);
}
.weather-day:last-child {
  border-bottom: 0;
}
.weather-day--bars {
  grid-template-columns: 2.4em 1.45em 2.6em minmax(0, 1fr) 2.6em;
}
.weather-day strong,
.weather-low {
  text-align: right;
}
.weather-low,
.weather-empty {
  color: var(--text-secondary);
}
.weather-empty {
  font-size: 0.9em;
  text-align: center;
}
.weather-track {
  position: relative;
  height: 0.32em;
  border-radius: 1em;
  background: var(--studio-control);
}
.weather-track i {
  position: absolute;
  inset-block: 0;
  min-width: 0.25em;
  border-radius: inherit;
  background: linear-gradient(90deg, var(--studio-info), var(--studio-warning));
}
</style>
