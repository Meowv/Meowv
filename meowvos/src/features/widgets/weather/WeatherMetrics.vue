<script setup lang="ts">
import { computed } from 'vue';
import type { WeatherDaily, WeatherPayload } from '@/core/api/types';
import { intlLocale, type Translate } from '@/i18n';
import { degrees, localTime, windDirection, windLevel } from './forecastDisplay';

const props = defineProps<{
  data: WeatherPayload;
  today?: WeatherDaily;
  unit: WeatherPayload['unit'];
  language: string;
  layout: 'summary' | 'grid' | 'list';
  t: Translate;
}>();

type Metric = { label: string; value: string; title?: string; standard?: string; detail?: string };

// US EPA AirNow AQI breakpoints.
const usAqiBreakpoints = [50, 100, 150, 200, 300];

const metrics = computed<Metric[]>(() => {
  const { data, t, today } = props;
  const wind =
    data.windSpeed == null
      ? '—'
      : [
          data.windSpeed >= 0.3 && data.windDirection != null
            ? t(`widget.weather.windDirection${windDirection(data.windDirection)}`)
            : '',
          t('widget.weather.windLevel', { level: windLevel(data.windSpeed) }),
        ]
          .filter(Boolean)
          .join(' ');
  const humidity = {
    label: t('widget.weather.humidity'),
    value: data.humidity == null ? '—' : `${Math.round(data.humidity)}%`,
  };
  const windMetric = {
    label: t('widget.weather.wind'),
    value: wind,
    title: data.windSpeed == null ? undefined : `${data.windSpeed} m/s`,
  };
  if (props.layout === 'summary') return [humidity, windMetric];

  const locale = intlLocale(props.language);
  const aqi = data.airQuality;
  const index = aqi == null ? undefined : Math.round(aqi.aqi);
  const category =
    aqi?.standard === 'US' && index != null
      ? t(`widget.weather.aqiLevel${usAqiBreakpoints.filter((limit) => index > limit).length}`)
      : undefined;
  return [
    { label: t('widget.weather.feelsLike'), value: degrees(data.feelsLike, props.unit) },
    {
      label: t('widget.weather.aqi'),
      standard: aqi && `${aqi.standard} AQI`,
      value: index == null ? '—' : String(index),
      detail: aqi?.stale ? t('widget.weather.oldAir') : category,
      title:
        [category, aqi?.stale ? t('widget.weather.oldAir') : null].filter(Boolean).join(' · ') ||
        undefined,
    },
    humidity,
    windMetric,
    {
      label: t('widget.weather.sunrise'),
      value: today?.sunrise == null ? '—' : localTime(today.sunrise, data.location, locale),
    },
    {
      label: t('widget.weather.sunset'),
      value: today?.sunset == null ? '—' : localTime(today.sunset, data.location, locale),
    },
  ];
});
</script>

<template>
  <dl class="weather-metrics" :class="`weather-metrics-${layout}`">
    <div v-for="metric in metrics" :key="metric.label" :title="metric.title">
      <dt>
        <abbr v-if="metric.standard" :title="metric.standard">{{ metric.standard }}</abbr><template
          v-else
          >{{ metric.label }}</template
        >
      </dt>
      <dd>
        {{ metric.value
        }}<small v-if="metric.detail && layout === 'grid'"> · {{ metric.detail }}</small>
      </dd>
    </div>
  </dl>
</template>

<style scoped>
.weather-metrics {
  display: grid;
  min-height: 0;
  gap: 0.4em 0.65em;
  font-size: 0.93em;
  line-height: 1.15;
}
.weather-metrics-grid,
.weather-metrics-summary {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}
.weather-metrics-grid {
  flex: 1;
  align-items: center;
}
.weather-metrics-grid dd {
  margin-top: 0.16em;
  font-size: clamp(12px, 11cqmin, 20px);
}
.weather-metrics-list {
  align-content: space-evenly;
  flex: 1;
}
.weather-metrics-list div {
  display: flex;
  align-items: baseline;
  gap: 0.2em;
  justify-content: space-between;
}
.weather-metrics-summary div {
  display: grid;
  gap: 0.25em;
}
.weather-metrics-summary div + div {
  border-inline-start: 1px solid var(--weather-divider);
  padding-inline-start: clamp(6px, 5cqw, 14px);
}
.weather-metrics-summary dd {
  font-size: clamp(11px, 8.4cqmin, 16px);
}
.weather-metrics-list div {
  padding-block: 0.28em;
  border-bottom: 1px solid var(--weather-divider);
}
.weather-metrics-list div:last-child {
  border-bottom: 0;
}
.weather-metrics dt {
  color: var(--weather-secondary);
  min-width: 0;
}
.weather-metrics dd {
  font-weight: 600;
  white-space: nowrap;
}
.weather-metrics-grid dd {
  display: flex;
  align-items: baseline;
  gap: 0.22em;
}
.weather-metrics dd small {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  font-size: 0.55em;
  color: var(--weather-secondary);
}

@container (max-height: 120px) {
  .weather-metrics-summary div {
    display: flex;
    align-items: baseline;
    gap: 0.35em;
  }
}
</style>
