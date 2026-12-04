<script setup lang="ts">
import { computed } from 'vue';
import type { WidgetConfig, WeatherWidgetType } from '@/domain/widget';
import type { WidgetSize } from '@/domain/desktop';
import type { WeatherPayload } from '@/core/api/types';
import type { Translate } from '@/i18n';
import { UiIcon, WeatherIcon, weatherIcon, weatherIconFromCode } from '@/shared/icons';
import { useWidgetRefreshToast } from '../runtime/useWidgetRefreshToast';
import WeatherHourlyStrip from './WeatherHourlyStrip.vue';
import WeatherDailyList from './WeatherDailyList.vue';
import {
  degrees,
  forecastDays,
  precipitationHint,
  upcomingHours,
  weatherHint,
  windLevel,
} from './forecastDisplay';
import { useWeather } from './useWeather';

const props = withDefaults(
  defineProps<{
    size: WidgetSize;
    variant?: WeatherWidgetType;
    config?: WidgetConfig<WeatherWidgetType>;
    language: string;
    previewData?: WeatherPayload;
    t: Translate;
  }>(),
  { variant: 'weather' },
);

const { state, reading, refresh } = useWeather(
  () => [
    props.config?.city?.trim() ?? '',
    props.language === 'zh' ? 'zh' : 'en',
    props.config?.unit === 'F' ? 'F' : 'C',
  ],
  () => !props.previewData,
);
const retry = useWidgetRefreshToast(
  () => state.value,
  refresh,
  (message) => `${props.t('widget.weather')} · ${props.t(message)}`,
);

const data = computed(() => props.previewData ?? reading.value);
const icon = computed(() => {
  const current = data.value;
  return current?.weatherCode !== undefined
    ? weatherIconFromCode(current.weatherCode, current.isDay)
    : weatherIcon(current?.icon, current?.condition);
});
const showHours = computed(
  () => props.variant === 'weather' && ['large', 'xlarge', 'tall'].includes(props.size),
);
const withBars = computed(
  () => props.variant === 'weather' && ['xlarge', 'tall'].includes(props.size),
);
const showDays = computed(() => props.variant === 'weatherDaily' || withBars.value);
const overview = computed(() => props.variant === 'weather' && props.size === 'medium');
const hours = computed(() => (data.value ? upcomingHours(data.value).slice(0, 6) : []));
const days = computed(() =>
  data.value ? forecastDays(data.value).slice(0, props.size === 'tall' ? 9 : 4) : [],
);
const hint = computed(() => (data.value && withBars.value ? weatherHint(data.value) : undefined));
const rain = computed(() => (data.value ? precipitationHint(data.value) : undefined));
const range = computed(() => {
  const { low, high } = data.value ?? {};
  return low == null && high == null
    ? ''
    : props.t('widget.weather.highLow', { high: degrees(high), low: degrees(low) });
});
const updatedLabel = computed(() =>
  data.value
    ? props.t('widget.weather.updatedAt', {
        time: new Date(data.value.updatedAt).toLocaleString(props.language),
      })
    : '',
);
</script>

<template>
  <section
    v-if="data"
    class="weather-card"
    :class="[
      `weather-size-${size}`,
      { 'weather-overview': overview, 'weather-preview': previewData },
    ]"
    :data-weather-theme="icon"
    :data-weather-variant="variant"
    :data-weather-wide="size === 'large' || undefined"
  >
    <div class="weather-content">
      <div class="weather-hero">
        <div class="weather-current">
          <div class="weather-location">
            <span :title="data.city">{{ data.city }}</span>
            <UiIcon
              v-if="data.location?.source === 'ip'"
              name="current-location"
              :size="13"
              :title="t('widget.weather.located')"
            />
          </div>
          <p class="weather-temperature">
            {{ degrees(data.temperature) }}<small>{{ data.unit }}</small>
          </p>
        </div>
        <div class="weather-summary">
          <WeatherIcon :name="icon" size="2em" />
          <p v-if="variant === 'weather'" class="weather-condition" :title="data.condition">
            {{ data.condition }}
          </p>
          <div
            v-if="variant !== 'weather' && range"
            class="weather-compact-range"
            :aria-label="range"
          >
            <strong>{{ degrees(data.high) }}</strong>
            <span>{{ degrees(data.low) }}</span>
          </div>
          <p v-else-if="range && size !== 'large'" class="weather-range">{{ range }}</p>
        </div>
      </div>

      <p v-if="hint" class="weather-hint"><UiIcon name="info" :size="13" />{{ t(hint) }}</p>
      <WeatherHourlyStrip v-if="showHours" :hours="hours" :location="data.location" :t="t" />
      <WeatherDailyList v-if="showDays" :days="days" :bars="withBars" :language="language" :t="t" />

      <dl v-if="variant === 'weatherDetails'" class="weather-metrics">
        <div>
          <dt>{{ t('widget.weather.precipitation') }}</dt>
          <dd>{{ rain ? t(rain.key, rain.params) : '—' }}</dd>
        </div>
        <div>
          <dt>{{ t('widget.weather.wind') }}</dt>
          <dd :title="data.windSpeed != null ? `${data.windSpeed} m/s` : undefined">
            {{
              data.windSpeed == null
                ? '—'
                : t('widget.weather.windLevel', { level: windLevel(data.windSpeed) })
            }}
          </dd>
        </div>
        <div>
          <dt>
            {{ t('widget.weather.aqi')
            }}<small v-if="data.airQuality"> · {{ data.airQuality.standard }}</small>
          </dt>
          <dd>
            {{ data.airQuality == null ? '—' : Math.round(data.airQuality.aqi) }}
            <small v-if="data.airQuality?.stale"> · {{ t('widget.weather.oldAir') }}</small>
          </dd>
        </div>
        <div>
          <dt>{{ t('widget.weather.feelsLike') }}</dt>
          <dd>{{ degrees(data.feelsLike) }}</dd>
        </div>
      </dl>
    </div>

    <footer v-if="!previewData && data.stale" class="weather-footer">
      <button
        type="button"
        class="weather-retry"
        :title="updatedLabel"
        :disabled="state.status === 'loading'"
        @click.stop="retry"
      >
        {{ t('widget.weather.stale') }}
      </button>
    </footer>
  </section>

  <div
    v-else-if="state.status === 'error'"
    class="grid h-full place-content-center justify-items-center gap-1 px-2 text-center text-[var(--text-secondary)]"
  >
    <UiIcon name="cloud-off" :size="24" />
    <span class="text-xs">{{ t(state.message) }}</span>
    <button type="button" class="text-xs underline" @click.stop="retry">
      {{ t('common.retry') }}
    </button>
  </div>
  <div
    v-else
    class="grid h-full place-items-center"
    role="status"
    :aria-label="t('common.loading')"
  >
    <span
      class="weather-spinner size-5 motion-safe:animate-spin rounded-full"
    />
  </div>
</template>

<style scoped>
.weather-spinner {
  border: 2px solid color-mix(in srgb, currentColor 25%, transparent);
  border-top-color: currentColor;
}
.weather-card {
  --weather-top: #4e79ad;
  --weather-bottom: #1e4777;
  position: relative;
  isolation: isolate;
  display: flex;
  flex-direction: column;
  box-sizing: border-box;
  width: 100%;
  height: 100%;
  color: var(--text);
  padding: min(8%, 15px);
  overflow: hidden;
  container-type: size;
  font-variant-numeric: tabular-nums;
}
.weather-card::before {
  content: '';
  position: absolute;
  inset: 0;
  z-index: -1;
  background: var(--glass-reflection), linear-gradient(155deg,
    light-dark(color-mix(in srgb, var(--weather-top) 24%, #eef5ff), var(--weather-top)),
    light-dark(color-mix(in srgb, var(--weather-bottom) 32%, #e8f2ff), var(--weather-bottom))
  );
  opacity: var(--widget-fill-opacity, 1);
}
.weather-card[data-weather-theme='clear-night'] {
  --weather-top: #263e64;
  --weather-bottom: #131e38;
}
.weather-card[data-weather-theme='partly-cloudy'] {
  --weather-top: #4e7199;
  --weather-bottom: #31567e;
}
.weather-card[data-weather-theme='partly-cloudy-night'] {
  --weather-top: #40536f;
  --weather-bottom: #24314e;
}
.weather-card[data-weather-theme='cloudy'] {
  --weather-top: #5b6e82;
  --weather-bottom: #394b62;
}
.weather-card[data-weather-theme='fog'] {
  --weather-top: #6c7682;
  --weather-bottom: #455361;
}
.weather-card:is([data-weather-theme='drizzle'], [data-weather-theme='rain']) {
  --weather-top: #536f86;
  --weather-bottom: #35495e;
}
.weather-card:is(
  [data-weather-theme='snow'],
  [data-weather-theme='sleet'],
  [data-weather-theme='freezing-rain']
) {
  --weather-top: #5e7d98;
  --weather-bottom: #3d556f;
}
.weather-card[data-weather-theme='thunderstorm'] {
  --weather-top: #505771;
  --weather-bottom: #283550;
}
.weather-content {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  gap: clamp(3px, 2.2cqmin, 10px);
  font-size: clamp(10px, 6.8cqmin, 14px);
}
.weather-hero {
  display: flex;
  justify-content: space-between;
  gap: 0.35em;
}
.weather-current,
.weather-summary {
  min-width: 0;
}
.weather-location {
  display: flex;
  align-items: center;
  gap: 0.3em;
  font-weight: 600;
}
.weather-location span,
.weather-condition {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.weather-temperature {
  font-size: clamp(24px, 26cqmin, 46px);
  line-height: 0.95;
  font-weight: 300;
  white-space: nowrap;
}
.weather-temperature small {
  font-size: 0.36em;
}
.weather-summary {
  display: grid;
  align-content: start;
  justify-items: end;
}
.weather-compact-range {
  display: grid;
  justify-items: end;
  font-size: 0.92em;
  line-height: 1.08;
}
.weather-compact-range span {
  color: var(--text-secondary);
}
.weather-range {
  white-space: nowrap;
  color: var(--text-secondary);
  font-size: 0.88em;
}
.weather-overview .weather-hero {
  flex: 1;
  flex-direction: column;
  justify-content: space-between;
}
.weather-overview .weather-summary {
  justify-items: start;
}
.weather-size-small {
  padding: min(5%, 10px);
}
.weather-size-small .weather-content {
  justify-content: center;
  font-size: clamp(10px, 12cqmin, 14px);
}
.weather-size-small .weather-temperature {
  font-size: clamp(20px, 29cqmin, 32px);
}
.weather-size-small .weather-summary {
  grid-template-columns: auto auto;
  column-gap: 0.25em;
  align-items: center;
}
.weather-size-small .weather-range {
  grid-column: 1 / -1;
}
.weather-size-large .weather-content {
  justify-content: space-between;
}
.weather-preview:not(.weather-overview) .weather-summary {
  padding-inline-end: calc(30px / var(--tile-scale, 1));
}
.weather-card:is(.weather-size-tall, .weather-size-xlarge) :deep(.weather-days) {
  flex: 1;
  align-content: stretch;
  grid-auto-rows: minmax(0, 1fr);
}
.weather-size-tall .weather-content {
  gap: clamp(2px, 1.8cqmin, 6px);
}
.weather-size-tall .weather-hero:has(.weather-range) {
  position: relative;
  padding-bottom: 1.1em;
}
.weather-size-tall .weather-range {
  position: absolute;
  right: 0;
  bottom: 0;
}
.weather-size-tall .weather-temperature {
  font-size: clamp(22px, 24cqmin, 36px);
}
.weather-hint {
  display: flex;
  align-items: center;
  gap: 0.4em;
  font-size: 0.87em;
  padding-block: 0.15em;
  border-block: 1px solid color-mix(in srgb, currentColor 18%, transparent);
}
.weather-metrics {
  display: grid;
  align-content: center;
  font-size: 0.93em;
}
.weather-metrics div {
  display: flex;
  justify-content: space-between;
  gap: 0.35em;
  border-bottom: 1px solid color-mix(in srgb, currentColor 14%, transparent);
  padding-block: 0.1em;
}
.weather-metrics div:last-child {
  border-bottom: 0;
}
.weather-metrics dd {
  font-weight: 600;
  text-align: right;
}
.weather-metrics small {
  color: var(--text-secondary);
}
.weather-footer {
  display: flex;
  justify-content: flex-end;
  align-items: baseline;
  gap: 3px;
  margin-top: 0.25em;
  font-size: clamp(8px, 4.8cqmin, 10px);
  color: var(--text-secondary);
}
.weather-retry {
  text-decoration: underline;
}
.weather-metrics,
.weather-card[data-weather-variant='weatherDaily'] :deep(.weather-days) {
  flex: 1;
  align-content: stretch;
  grid-auto-rows: minmax(min-content, 1fr);
}
.weather-metrics div {
  align-items: center;
}
@container (max-height: 145px) {
  .weather-size-medium .weather-content {
    gap: 2px;
  }
  .weather-size-medium .weather-temperature {
    font-size: clamp(22px, 20cqmin, 34px);
  }
}
@container (max-height: 270px) {
  .weather-size-tall :deep(.weather-day:nth-child(n + 8)) {
    display: none;
  }
}
</style>
