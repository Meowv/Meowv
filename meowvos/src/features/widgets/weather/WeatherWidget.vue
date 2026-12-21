<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import type { WidgetConfig, WeatherWidgetType } from '@/domain/widget';
import type { WidgetSize } from '@/domain/desktop';
import type { WeatherPayload } from '@/core/api/types';
import { intlLocale, type Translate } from '@/i18n';
import { UiIcon, weatherIcon, weatherIconFromCode } from '@/shared/icons';
import { useWidgetRefreshToast } from '../runtime/useWidgetRefreshToast';
import WeatherCurrent from './WeatherCurrent.vue';
import WeatherHourlyStrip from './WeatherHourlyStrip.vue';
import WeatherDailyList from './WeatherDailyList.vue';
import WeatherMetrics from './WeatherMetrics.vue';
import { forecastDays, localDate, localTime, upcomingHours, weatherTrend } from './forecastDisplay';
import { useWeather } from './useWeather';
import { weatherQuery } from './weatherConfig';
import './weatherPalette.css';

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
  () => [weatherQuery(props.config), props.language === 'zh' ? 'zh' : 'en'],
  () => !props.previewData,
);
const retry = useWidgetRefreshToast(
  () => state.value,
  refresh,
  (message) => `${props.t('widget.weather')} · ${props.t(message)}`,
);

const card = ref<HTMLElement>();
const listViewport = ref<HTMLElement>();
const cardWidth = ref<number>();
const listHeight = ref<number>();
watch(
  [card, listViewport],
  ([cardElement, listElement], _, onCleanup) => {
    if (!cardElement || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver((entries) => {
      for (const { target, contentRect } of entries) {
        if (target === cardElement && contentRect.width > 0) cardWidth.value = contentRect.width;
        if (target === listElement && contentRect.height > 0) listHeight.value = contentRect.height;
      }
    });
    observer.observe(cardElement);
    if (listElement) observer.observe(listElement);
    onCleanup(() => observer.disconnect());
  },
  { flush: 'post' },
);

const clock = ref(Date.now());
let timer: ReturnType<typeof setInterval> | undefined;
onMounted(() => {
  if (!props.previewData)
    timer = setInterval(() => {
      clock.value = Date.now();
    }, 60_000);
});
onUnmounted(() => clearInterval(timer));

const data = computed(() => props.previewData ?? reading.value);
const mode = computed(() => {
  if (props.variant === 'weatherDaily') return 'daily';
  if (props.variant === 'weatherDetails') return 'details';
  if (props.size === 'mini' || props.size === 'slim' || props.size === 'portrait') return 'small';
  return props.size;
});
const unit = computed(() => (props.config?.unit === 'F' ? 'F' : 'C'));
const now = computed(() => props.previewData?.updatedAt ?? clock.value);
const observedToday = computed(() =>
  data.value ? localDate(data.value.updatedAt, data.value.location) : '',
);
const today = computed(() => localDate(now.value, data.value?.location));
const stale = computed(
  () =>
    !!data.value &&
    !props.previewData &&
    (data.value.stale || now.value - data.value.updatedAt >= 60 * 60_000),
);
const icon = computed(() => {
  const reading = data.value;
  return reading?.weatherCode !== undefined
    ? weatherIconFromCode(reading.weatherCode, reading.isDay)
    : weatherIcon(reading?.icon, reading?.condition);
});

const current = computed(() =>
  data.value && !stale.value
    ? { temperature: data.value.temperature, icon: icon.value }
    : undefined,
);
const showHours = computed(() => ['large', 'tall', 'xlarge'].includes(mode.value));
const allDays = computed(() => (data.value ? forecastDays(data.value, today.value) : []));
const todayForecast = computed(() => allDays.value.find(({ date }) => date === today.value));
const currentDisplay = computed(() => {
  const current = data.value;
  if (!current || observedToday.value === today.value) return current;
  return {
    ...current,
    low: todayForecast.value?.low ?? undefined,
    high: todayForecast.value?.high ?? undefined,
  };
});
const hours = computed(() => {
  if (!data.value || !showHours.value) return [];
  const width = cardWidth.value ?? 290;
  const count =
    mode.value === 'tall'
      ? Math.min(5, Math.max(4, Math.floor(width / 34)))
      : Math.min(8, Math.max(6, Math.floor(width / 38)));
  return upcomingHours(data.value, now.value).slice(0, count - Number(!!current.value));
});
const days = computed(() => {
  const width = cardWidth.value ?? 145;
  const fontSize = Math.min(13, Math.max(9, width * 0.076));
  const iconSize = Math.min(17, Math.max(12, width * 0.08));
  const rowHeight = Math.max(fontSize * 1.45, iconSize + 1);
  const fitting = Math.floor((listHeight.value ?? 166) / rowHeight);
  const count =
    mode.value === 'tall' ? Math.min(10, Math.max(7, fitting)) : mode.value === 'xlarge' ? 6 : 5;
  return allDays.value.slice(0, count);
});
const largeDays = computed(() => {
  const count = listHeight.value != null && listHeight.value < 52 ? 2 : 3;
  return allDays.value.filter(({ date }) => date !== today.value).slice(0, count);
});
const trend = computed(() =>
  data.value && (mode.value === 'large' || mode.value === 'xlarge')
    ? weatherTrend(data.value, now.value, today.value, !stale.value)
    : undefined,
);
const updatedLabel = computed(() =>
  data.value
    ? props.t('widget.weather.updatedAt', {
        time: localTime(
          data.value.updatedAt,
          data.value.location,
          intlLocale(props.language),
          true,
        ),
      })
    : '',
);
</script>

<template>
  <section
    v-if="data && currentDisplay"
    ref="card"
    class="weather-card"
    :class="[`weather-layout-${mode}`, { 'weather-preview': previewData }]"
    :data-weather-theme="icon"
    :data-weather-variant="variant"
  >
    <div class="weather-content">
      <WeatherCurrent :data="currentDisplay" :icon="icon" :mode="mode" :unit="unit" :t="t" />

      <p v-if="trend" class="weather-hint" :title="t(trend.key, trend.params)">
        {{ t(trend.key, trend.params) }}
      </p>

      <div class="weather-hours-section" :class="{ 'weather-large-body': mode === 'large' }">
        <WeatherHourlyStrip
          v-if="showHours"
          :hours="hours"
          :current="current"
          :location="data.location"
          :unit="unit"
          :t="t"
        />

        <div v-if="mode === 'large'" ref="listViewport" class="weather-large-days">
          <WeatherDailyList
            :days="largeDays"
            :today="today"
            :unit="unit"
            :language="language"
            :t="t"
          />
        </div>
      </div>

      <WeatherMetrics
        v-if="mode === 'medium' || mode === 'details'"
        class="weather-metrics-section"
        :data="data"
        :today="todayForecast"
        :unit="unit"
        :language="language"
        :layout="mode === 'medium' ? 'summary' : 'grid'"
        :t="t"
      />

      <div v-if="mode === 'daily' || mode === 'tall' || mode === 'xlarge'" class="weather-outlook">
        <div class="weather-outlook-days">
          <h3 v-if="mode !== 'daily' && days.length" class="weather-section-title">
            {{ t('widget.weather.daysCount', { count: days.length }) }}
          </h3>
          <div ref="listViewport" class="weather-outlook-list">
            <WeatherDailyList
              :days="days"
              :today="today"
              :current="observedToday === today ? current?.temperature : undefined"
              :unit="unit"
              :language="language"
              :t="t"
            />
          </div>
        </div>

        <div v-if="mode === 'xlarge'" class="weather-outlook-metrics">
          <h3 class="weather-section-title">{{ t('widget.weather.details') }}</h3>
          <WeatherMetrics
            :data="data"
            :today="todayForecast"
            :unit="unit"
            :language="language"
            layout="list"
            :t="t"
          />
        </div>
      </div>
    </div>

    <footer v-if="stale" class="weather-footer">
      <span>{{ updatedLabel }}</span>
      <button
        type="button"
        :title="updatedLabel"
        :aria-label="t('widget.weather.stale')"
        :disabled="state.status === 'loading'"
        @click.stop="retry"
      >
        {{ t('common.retry') }}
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
    <span class="weather-spinner size-5 motion-safe:animate-spin rounded-full" />
  </div>
</template>

<style scoped src="./weatherTheme.css"></style>
<style scoped>
.weather-spinner {
  border: 2px solid color-mix(in srgb, currentColor 25%, transparent);
  border-top-color: currentColor;
}
.weather-card {
  position: relative;
  isolation: isolate;
  display: flex;
  flex-direction: column;
  box-sizing: border-box;
  width: 100%;
  height: 100%;
  padding: clamp(8px, 7%, 15px);
  overflow: hidden;
  container-type: size;
  font-family: var(--font-numeric);
  font-variant-numeric: tabular-nums;
}
.weather-content {
  --weather-section-gap: clamp(3px, 3cqmin, 9px);
  --weather-city-size: clamp(11px, 9cqmin, 15px);
  --weather-temp-size: clamp(29px, 31cqmin, 54px);
  --weather-main-icon: clamp(26px, 30cqmin, 47px);
  --weather-forecast-icon: clamp(12px, 10cqmin, 19px);
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  gap: var(--weather-section-gap);
  font-size: clamp(9px, 7.6cqmin, 13px);
  line-height: 1.25;
}
.weather-layout-small {
  padding: clamp(6px, 5%, 10px);
}
.weather-layout-small .weather-content {
  --weather-temp-size: clamp(20px, 61cqmin, 34px);
  --weather-main-icon: clamp(19px, 55cqmin, 30px);
  --weather-city-size: clamp(10px, 24cqmin, 14px);
  justify-content: center;
  font-size: clamp(9px, 23cqmin, 12px);
}
.weather-layout-medium .weather-content {
  --weather-section-gap: clamp(4px, 4cqh, 9px);
}
.weather-layout-large .weather-content {
  --weather-temp-size: clamp(24px, 26cqmin, 49px);
  --weather-main-icon: clamp(21px, 25cqmin, 43px);
}
.weather-layout-tall .weather-content {
  --weather-temp-size: clamp(24px, 24cqmin, 39px);
  --weather-main-icon: clamp(21px, 22cqmin, 38px);
  --weather-forecast-icon: clamp(12px, 8cqmin, 17px);
  --weather-section-gap: clamp(3px, 2.6cqmin, 7px);
}
.weather-preview :deep(.weather-location) {
  max-width: max(48%, calc(100cqw - 38px / var(--tile-scale, 1)));
}
.weather-preview :deep(.weather-current-details-temp),
.weather-preview :deep(.weather-current-caption) {
  margin-inline-end: calc(32px / var(--tile-scale, 1));
}
.weather-preview.weather-layout-large :deep(.weather-condition) {
  margin-inline-end: calc(40px / var(--tile-scale, 1));
}
.weather-hint {
  flex: none;
  color: var(--weather-secondary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.weather-metrics-section,
.weather-outlook {
  border-top: 1px solid var(--weather-divider);
  padding-block-start: var(--weather-section-gap);
}
.weather-hours-section {
  display: contents;
}
.weather-large-body {
  display: grid;
  grid-template-columns: minmax(0, 3fr) minmax(0, 2fr);
  gap: clamp(6px, 2.5cqw, 14px);
  flex: 1;
  min-height: 0;
  border-top: 1px solid var(--weather-divider);
  padding-block-start: var(--weather-section-gap);
}
.weather-large-body :deep(.weather-hours) {
  height: 100%;
  border-top: 0;
  padding-block-start: 0;
  align-content: space-between;
}
.weather-large-body :deep(.weather-hour) {
  align-content: space-between;
}
.weather-large-days {
  display: flex;
  min-height: 0;
  border-inline-start: 1px solid var(--weather-divider);
  padding-inline-start: clamp(6px, 2.5cqw, 14px);
}
.weather-large-days :deep(.weather-days) {
  flex: 1;
  align-content: stretch;
}
.weather-large-days :deep(.weather-day) {
  min-height: 0;
  font-size: 0.95em;
}
.weather-outlook {
  flex: 1;
  min-height: 0;
  display: grid;
}
.weather-layout-xlarge .weather-outlook {
  grid-template-columns: minmax(0, 3fr) minmax(0, 2fr);
  gap: clamp(6px, 4cqw, 18px);
}
.weather-outlook-days,
.weather-outlook-metrics {
  display: flex;
  flex-direction: column;
  min-height: 0;
  gap: 0.25em;
}
.weather-outlook-list {
  display: flex;
  flex: 1;
  min-height: 0;
}
.weather-outlook-metrics {
  border-inline-start: 1px solid var(--weather-divider);
  padding-inline-start: clamp(5px, 2.7cqw, 13px);
}
.weather-section-title {
  font-weight: var(--font-weight-semibold);
  color: var(--weather-secondary);
}
.weather-footer {
  display: flex;
  justify-content: flex-end;
  gap: 0.5em;
  padding-top: 0.25em;
  font-size: clamp(8px, 5cqmin, 10px);
  color: var(--weather-secondary);
}
.weather-footer button {
  color: var(--weather-text);
  text-decoration: underline;
}

@container (max-width: 137px) {
  .weather-content {
    --weather-temp-size: clamp(22px, 29cqmin, 36px);
  }
  .weather-layout-small .weather-content {
    --weather-temp-size: clamp(19px, 52cqmin, 30px);
  }
}
/* 侧边栏 large 卡片只有桌面卡片约四分之三高；压缩排版，避免提示文字被 flex 挤压裁切。 */
@container (max-height: 190px) {
  .weather-layout-large .weather-content {
    --weather-section-gap: 3px;
    --weather-city-size: clamp(11px, 8cqmin, 14px);
    --weather-temp-size: clamp(24px, 21cqmin, 34px);
    --weather-main-icon: clamp(21px, 19cqmin, 30px);
    --weather-forecast-icon: clamp(12px, 7.5cqmin, 14px);
    font-size: var(--text-caption-size);
  }
}
@container (max-height: 108px) {
  .weather-layout-large .weather-content {
    --weather-section-gap: 3px;
    --weather-temp-size: 24px;
    --weather-main-icon: 23px;
  }
}
</style>
