<script setup lang="ts">
import { computed, onMounted, onBeforeUnmount, ref } from 'vue';
import type { WeatherLocationOption } from '@/domain/widget';
import { intlLocale, type Translate } from '@/i18n';
import { WeatherIcon } from '@/shared/icons';
import { degrees, localDate, localTime } from './forecastDisplay';
import { useWeather } from './useWeather';
import { readingIcon, weatherLocationLabel } from './weatherScenes';

const props = defineProps<{
  location: WeatherLocationOption | string;
  name: string;
  language: 'zh' | 'en';
  unit: 'C' | 'F';
  now: number;
  selected: boolean;
  enabled: boolean;
  t: Translate;
}>();
const card = ref<HTMLButtonElement>();
const inView = ref(typeof IntersectionObserver === 'undefined');
let observer: IntersectionObserver | undefined;
onMounted(() => {
  if (!card.value || typeof IntersectionObserver === 'undefined') return;
  observer = new IntersectionObserver(([entry]) => {
    inView.value = !!entry?.isIntersecting;
  });
  observer.observe(card.value);
});
onBeforeUnmount(() => observer?.disconnect());

const { reading, state } = useWeather(
  () => [props.location, props.language],
  () => props.enabled && inView.value,
);
const city = computed(() => reading.value?.city || props.name);
const time = computed(() => {
  const location = reading.value?.location;
  if (props.location === '') return props.t(weatherLocationLabel(location?.source));
  return location ? localTime(props.now, location, intlLocale(props.language)) : '';
});
const today = computed(() => reading.value && localDate(props.now, reading.value.location));
const range = computed(() => {
  const data = reading.value;
  if (!data) return '';
  const date = today.value;
  const day = data.daily?.find((entry) => entry.date === date);
  const sameDay = localDate(data.updatedAt, data.location) === date;
  const low = day?.low ?? (sameDay ? data.low : undefined);
  const high = day?.high ?? (sameDay ? data.high : undefined);
  if (low == null && high == null) return '';
  return props.t('widget.weather.highLow', {
    high: degrees(high, props.unit),
    low: degrees(low, props.unit),
  });
});
</script>

<template>
  <button
    ref="card"
    type="button"
    class="weather-city weather-palette"
    :aria-pressed="selected"
    :data-weather-theme="reading ? readingIcon(reading) : 'cloudy'"
  >
    <span class="weather-city-main">
      <strong class="truncate" :title="city">{{ city }}</strong>
      <span v-if="time">{{ time }}</span>
    </span>
    <span class="weather-city-temperature">{{ degrees(reading?.temperature, unit) }}</span>
    <span class="weather-city-condition">
      <WeatherIcon v-if="reading" :name="readingIcon(reading)" :size="18" />
      {{ reading?.condition || (state.status === 'error' ? t(state.message) : '—') }}
    </span>
    <span class="weather-city-range">{{ range }}</span>
  </button>
</template>

<style scoped>
.weather-city {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-content: space-between;
  align-items: start;
  gap: 10px 8px;
  width: 100%;
  min-height: 94px;
  padding: 11px 12px;
  border-radius: var(--weather-card-radius);
  color: var(--weather-text);
  background:
    var(--glass-reflection), linear-gradient(155deg, var(--weather-top), var(--weather-bottom));
  box-shadow: inset 0 0 0 1px var(--weather-divider);
  text-align: start;
}
.weather-city:hover {
  box-shadow: inset 0 0 0 1px var(--meowv-os-accent);
}
.weather-city[aria-pressed='true'] {
  background:
    var(--glass-reflection), linear-gradient(var(--meowv-os-selected), var(--meowv-os-selected)),
    linear-gradient(155deg, var(--weather-top), var(--weather-bottom));
  box-shadow:
    inset 0 0 0 1px var(--meowv-os-accent),
    var(--weather-card-shadow);
}
.weather-city-main {
  display: grid;
  min-width: 0;
  gap: 3px;
}
.weather-city-main strong {
  min-width: 0;
  font-size: var(--text-label-size);
  font-weight: var(--font-weight-semibold);
  line-height: 1.25;
}
.weather-city-main span,
.weather-city-condition,
.weather-city-range {
  color: var(--weather-secondary);
  font-size: var(--text-micro-size);
  line-height: 1.4;
}
.weather-city-condition {
  display: flex;
  min-width: 0;
  align-items: center;
  gap: 4px;
  overflow-wrap: anywhere;
}
.weather-city-condition :deep(svg) {
  flex: none;
}
.weather-city-range {
  align-self: center;
  text-align: end;
}
.weather-city-temperature {
  justify-self: end;
  font-size: calc(28px + var(--ui-text-step));
  font-variant-numeric: tabular-nums;
  font-weight: var(--font-weight-medium);
  line-height: var(--leading-display);
  letter-spacing: -0.055em;
}
</style>
