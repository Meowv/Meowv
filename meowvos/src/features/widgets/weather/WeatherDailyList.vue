<script setup lang="ts">
import { computed } from 'vue';
import type { WeatherDaily, WeatherPayload } from '@/core/api/types';
import { intlLocale, type Translate } from '@/i18n';
import { WeatherIcon, weatherIconFromCode } from '@/shared/icons';
import { degrees, nextDate, temperatureColor } from './forecastDisplay';

const props = defineProps<{
  days: readonly WeatherDaily[];
  dashboard?: boolean;
  today: string;
  current?: number;
  unit: WeatherPayload['unit'];
  language: string;
  t: Translate;
}>();

const calendar = computed(
  () => new Intl.DateTimeFormat(intlLocale(props.language), { weekday: 'short', timeZone: 'UTC' }),
);
const tomorrow = computed(() => nextDate(props.today));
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
    background: `linear-gradient(90deg, ${temperatureColor(day.low)}, ${temperatureColor(day.high)})`,
  };
}

function currentPosition(day: WeatherDaily) {
  if (
    day.date !== props.today ||
    props.current == null ||
    day.low == null ||
    day.high == null ||
    day.high < day.low
  )
    return undefined;
  const { min, span } = bounds.value;
  const withinRange = Math.min(day.high, Math.max(day.low, props.current));
  return `${((withinRange - min) / span) * 100}%`;
}

function dayLabel(date: string): string {
  if (date === props.today) return props.t('widget.weather.today');
  if (date === tomorrow.value) return props.t('widget.weather.tomorrow');
  return calendar.value.format(new Date(date));
}
</script>

<template>
  <ol
    v-if="days.length"
    class="weather-days"
    :class="{ 'weather-days--dashboard': dashboard }"
    :aria-label="t('widget.weather.daily')"
    data-weather-days
  >
    <li v-for="day in days" :key="day.date" class="weather-day">
      <time :datetime="day.date" :title="day.date">{{ dayLabel(day.date) }}</time>
      <span v-if="dashboard" class="weather-day-forecast">
        <WeatherIcon
          :name="weatherIconFromCode(day.weatherCode)"
          size="var(--weather-forecast-icon)"
        />
        <small v-if="day.precipitationProbability != null && day.precipitationProbability > 0">
          {{ Math.round(day.precipitationProbability) }}%
        </small>
      </span>
      <WeatherIcon
        v-else
        :name="weatherIconFromCode(day.weatherCode)"
        size="var(--weather-forecast-icon)"
      />
      <span class="weather-low">{{ degrees(day.low, unit) }}</span>
      <span class="weather-track" aria-hidden="true">
        <i v-if="tempRange(day)" :style="tempRange(day)" />
        <b v-if="currentPosition(day)" :style="{ left: currentPosition(day) }" />
      </span>
      <strong>{{ degrees(day.high, unit) }}</strong>
    </li>
  </ol>
  <p v-else class="weather-empty">{{ t('widget.weather.noDaily') }}</p>
</template>

<style scoped>
.weather-days {
  display: grid;
  grid-auto-rows: minmax(min-content, 1fr);
  align-content: stretch;
  flex: 1;
  min-height: 0;
}
.weather-day {
  display: grid;
  grid-template-columns:
    minmax(2.4em, auto) var(--weather-forecast-icon) 2.7em minmax(4px, 1fr)
    2.7em;
  align-items: center;
  column-gap: 0.35em;
  min-height: 1.45em;
  line-height: 1.12;
  border-bottom: 1px solid var(--weather-divider);
}
.weather-day:last-child {
  border-bottom: 0;
}
.weather-day strong,
.weather-low {
  text-align: right;
  white-space: nowrap;
}
.weather-low,
.weather-empty {
  color: var(--weather-secondary);
}
.weather-empty {
  font-size: 0.9em;
  text-align: center;
}
.weather-track {
  position: relative;
  height: 0.34em;
  border-radius: 1em;
  background: var(--weather-track);
}
.weather-track i {
  position: absolute;
  inset-block: 0;
  min-width: 0.25em;
  border-radius: inherit;
}
.weather-track b {
  position: absolute;
  width: 0.42em;
  height: 0.42em;
  inset-block-start: 50%;
  border-radius: 50%;
  background: var(--weather-text);
  transform: translate(-50%, -50%);
  box-shadow: 0 0 0 1px var(--weather-divider);
}
.weather-days--dashboard .weather-day {
  min-height: 36px;
}
.weather-day-forecast {
  display: grid;
  place-items: center;
  gap: 1px;
}
.weather-day-forecast small {
  color: var(--weather-accent-soft);
  font-size: var(--text-micro-size);
}
</style>
