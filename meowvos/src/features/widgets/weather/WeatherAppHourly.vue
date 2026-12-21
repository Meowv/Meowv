<script setup lang="ts">
import { computed, ref } from 'vue';
import type { WeatherHourly, WeatherPayload } from '@/core/api/types';
import { intlLocale, type Translate } from '@/i18n';
import { UiIcon, WeatherIcon, weatherIconFromCode } from '@/shared/icons';
import {
  degrees,
  forecastHour,
  localTime,
  upcomingHours,
  windDirection,
  windLevel,
} from './forecastDisplay';
import { readingIcon } from './weatherScenes';

const props = defineProps<{
  data: WeatherPayload;
  fresh: boolean;
  now: number;
  unit: 'C' | 'F';
  language: string;
  t: Translate;
}>();
const modes = ['conditions', 'precipitation', 'wind'] as const;
const mode = ref<(typeof modes)[number]>('conditions');
const strip = ref<HTMLElement>();
const hours = computed(() =>
  upcomingHours(props.data, props.now)
    .filter(({ time }) => time <= props.now + 24 * 60 * 60_000)
    .slice(0, 24),
);
const nowRow = computed<WeatherHourly>(() => ({
  time: props.now,
  temperature: props.data.temperature,
  windDirection: props.data.windDirection,
  windSpeed: props.data.windSpeed,
  precipitation: props.data.precipitation,
}));
const items = computed(() => {
  const weather = hours.value.map((row) => ({
    row,
    event: undefined as 'sunrise' | 'sunset' | undefined,
  }));
  const end = hours.value.at(-1)?.time ?? props.now;
  if (mode.value === 'conditions') {
    for (const day of props.data.daily ?? []) {
      for (const event of ['sunrise', 'sunset'] as const) {
        const time = day[event];
        if (time && time > props.now && time <= end) weather.push({ row: { time }, event });
      }
    }
  }
  const upcoming = weather.sort((a, b) => a.row.time - b.row.time);
  return !props.fresh ? upcoming : [{ row: nowRow.value, event: undefined }, ...upcoming];
});

function label(row: WeatherHourly, solar?: 'sunrise' | 'sunset') {
  if (row === nowRow.value) return props.t('widget.weather.now');
  if (solar) return localTime(row.time, props.data.location, intlLocale(props.language));
  return props.t('widget.weather.hour', { hour: forecastHour(row.time, props.data.location) });
}

function change(next: (typeof modes)[number]) {
  mode.value = next;
  strip.value?.scrollTo?.({ left: 0 });
}

const dragging = ref(false);
let held: { id: number; x: number; left: number } | undefined;

function startPan(event: PointerEvent) {
  const element = strip.value;
  if (
    !element ||
    !event.isPrimary ||
    event.button !== 0 ||
    event.pointerType === 'touch' ||
    element.scrollWidth <= element.clientWidth
  )
    return;
  held = { id: event.pointerId, x: event.clientX, left: element.scrollLeft };
  element.setPointerCapture(event.pointerId);
  element.focus({ preventScroll: true });
  event.preventDefault();
}

function movePan(event: PointerEvent) {
  if (!held || held.id !== event.pointerId || !strip.value) return;
  const distance = event.clientX - held.x;
  if (!dragging.value && Math.abs(distance) < 4) return;
  dragging.value = true;
  strip.value.scrollLeft = held.left - distance;
}

function endPan(event: PointerEvent) {
  if (event.pointerId !== held?.id) return;
  held = undefined;
  dragging.value = false;
}

function scrollByKey(event: KeyboardEvent) {
  const element = strip.value;
  if (!element) return;
  const direction =
    event.key === 'PageDown' || event.key === 'ArrowRight'
      ? 1
      : event.key === 'PageUp' || event.key === 'ArrowLeft'
        ? -1
        : 0;
  if (direction)
    element.scrollLeft += direction * (event.key.startsWith('Page') ? element.clientWidth : 63);
  else if (event.key === 'Home') element.scrollLeft = 0;
  else if (event.key === 'End') element.scrollLeft = element.scrollWidth;
  else return;
  event.preventDefault();
}
</script>

<template>
  <section class="weather-app-card weather-app-hours">
    <header class="weather-hour-header">
      <div>
        <h3>{{ t('widget.weather.hourly') }}</h3>
        <small v-if="mode === 'conditions'">°{{ unit }}</small>
      </div>
      <div
        class="weather-hour-modes weather-segmented"
        role="group"
        :aria-label="t('weatherApp.hourMode')"
      >
        <button
          v-for="item in modes"
          :key="item"
          type="button"
          :aria-pressed="mode === item"
          @click="change(item)"
        >
          {{ t('weatherApp.' + item) }}
        </button>
      </div>
    </header>
    <div
      v-if="items.length"
      ref="strip"
      class="weather-hour-scroll"
      :data-dragging="dragging ? '' : undefined"
      tabindex="0"
      @pointerdown="startPan"
      @pointermove="movePan"
      @pointerup="endPan"
      @pointercancel="endPan"
      @lostpointercapture="endPan"
      @keydown="scrollByKey"
      :aria-label="t('widget.weather.hourly')"
    >
      <ol class="weather-hour-list">
        <li
          v-for="{ row, event } in items"
          :key="`${row.time}-${event ?? 'forecast'}`"
          class="weather-app-hour"
        >
          <time :datetime="new Date(row.time).toISOString()">{{ label(row, event) }}</time>
          <template v-if="event">
            <UiIcon name="sun" :size="22" class="weather-solar-icon" />
            <span>{{ t('widget.weather.' + event) }}</span>
          </template>
          <template v-else-if="mode === 'conditions'">
            <WeatherIcon
              :name="
                row === nowRow ? readingIcon(data) : weatherIconFromCode(row.weatherCode, row.isDay)
              "
              :size="27"
            />
            <strong>{{ degrees(row.temperature, unit) }}</strong>
            <small>{{
              row.precipitationProbability == null
                ? ''
                : `${Math.round(row.precipitationProbability)}%`
            }}</small>
          </template>
          <template v-else-if="mode === 'precipitation'">
            <div class="weather-rain-bar" aria-hidden="true">
              <i
                v-if="row.precipitationProbability != null"
                :style="{ height: `${Math.min(100, Math.max(0, row.precipitationProbability))}%` }"
              />
            </div>
            <strong>{{
              row.precipitationProbability == null
                ? '—'
                : `${Math.round(row.precipitationProbability)}%`
            }}</strong>
            <small>{{ row.precipitation == null ? '—' : `${row.precipitation} mm` }}</small>
          </template>
          <template v-else>
            <span
              v-if="row.windDirection != null"
              class="weather-hour-direction"
              :style="{ transform: `rotate(${row.windDirection + 180}deg)` }"
              :aria-label="t('widget.weather.windDirection' + windDirection(row.windDirection))"
              >↑</span
            >
            <span v-else class="weather-hour-direction">—</span>
            <strong>{{ row.windSpeed == null ? '—' : `${row.windSpeed.toFixed(1)} m/s` }}</strong>
            <small>{{
              row.windSpeed == null
                ? '—'
                : t('widget.weather.windLevel', { level: windLevel(row.windSpeed) })
            }}</small>
          </template>
        </li>
      </ol>
    </div>
    <p v-else class="weather-empty">{{ t('widget.weather.noHourly') }}</p>
  </section>
</template>

<style scoped>
.weather-hour-header {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
}
.weather-hour-header small {
  color: var(--weather-muted);
  font-size: var(--text-micro-size);
  white-space: nowrap;
}
.weather-hour-scroll {
  overflow-x: auto;
  margin-top: 10px;
  padding-bottom: 5px;
  scrollbar-width: none;
  overscroll-behavior-inline: contain;
}
.weather-hour-scroll::-webkit-scrollbar {
  display: none;
}
@media (pointer: fine) {
  .weather-hour-scroll {
    cursor: grab;
  }
  .weather-hour-scroll[data-dragging] {
    cursor: grabbing;
    user-select: none;
  }
}
.weather-hour-list {
  display: flex;
  width: max-content;
  min-width: 100%;
  gap: 4px;
}
.weather-app-hour {
  display: grid;
  flex: 0 0 59px;
  grid-template-rows: 17px 29px 17px 15px;
  justify-items: center;
  align-items: center;
  gap: 3px;
}
.weather-app-hour time,
.weather-app-hour span {
  color: var(--weather-muted);
  font-size: var(--text-micro-size);
  white-space: nowrap;
}
.weather-app-hour strong {
  font-size: var(--text-caption-size);
  white-space: nowrap;
}
.weather-app-hour small {
  color: var(--weather-probability);
  font-size: var(--text-micro-size);
  white-space: nowrap;
}
.weather-app-hour .weather-hour-direction {
  font-size: 24px;
}
.weather-rain-bar {
  position: relative;
  align-self: stretch;
  width: 8px;
  border-radius: 4px;
  background: var(--weather-track);
}
.weather-rain-bar i {
  position: absolute;
  inset: auto 0 0;
  border-radius: inherit;
  background: var(--weather-accent);
}
.weather-solar-icon {
  color: var(--meowv-os-warning);
}
</style>
