<script setup lang="ts">
import { computed } from 'vue';
import type { WeatherDaily, WeatherPayload } from '@/core/api/types';
import { intlLocale, type Translate } from '@/i18n';
import { UiIcon, type UiIconName } from '@/shared/icons';
import { degrees, localTime, windDirection, windLevel } from './forecastDisplay';

const props = defineProps<{
  data: WeatherPayload;
  days: WeatherDaily[];
  today?: WeatherDaily;
  now: number;
  unit: 'C' | 'F';
  language: string;
  t: Translate;
}>();
const aqiLimits = [50, 100, 150, 200, 300, 500];
const uvLimits = [2, 5, 7, 10, 12];
const aqi = computed(() => props.data.airQuality);
const airIndex = computed(() => aqi.value && Math.round(aqi.value.aqi));
const aqiLevel = computed(() =>
  airIndex.value == null
    ? 0
    : Math.min(5, aqiLimits.filter((limit) => airIndex.value! > limit).length),
);
const airPosition = computed(() => {
  const value = airIndex.value;
  if (value == null) return undefined;
  const level = aqiLevel.value;
  const low = aqiLimits[level - 1] ?? 0;
  const high = aqiLimits[level]!;
  return aqi.value?.standard === 'US'
    ? ((level + Math.min(1, (value - low) / (high - low))) / aqiLimits.length) * 100
    : undefined;
});
const wind = computed(() =>
  props.data.windSpeed == null
    ? '—'
    : props.t('widget.weather.windLevel', { level: windLevel(props.data.windSpeed) }),
);
const direction = computed(() => {
  const bearing = props.data.windDirection;
  return bearing == null
    ? '—'
    : `${props.t('widget.weather.windDirection' + windDirection(bearing))} · ${Math.round(bearing)}°`;
});
const sunlight = computed(() => {
  const { today, now, days } = props;
  const rise = today?.sunrise;
  const set = today?.sunset;
  const nextRise = days.find((day) => day.sunrise != null && day.sunrise >= now)?.sunrise;
  const sunsetNext = rise != null && set != null && rise <= now && now < set;
  const upcoming = sunsetNext ? set : (nextRise ?? (set && set >= now ? set : undefined));
  const event = sunsetNext || (upcoming != null && upcoming === set) ? 'sunset' : 'sunrise';
  const progress =
    rise == null || set == null || set <= rise
      ? undefined
      : Math.min(1, Math.max(0, (now - rise) / (set - rise)));
  return { rise, set, upcoming, event, progress };
});
const uv = computed(() => {
  const hour = (props.data.hourly ?? []).filter((row) => row.time <= props.now).at(-1);
  const value = hour && props.now - hour.time < 60 * 60_000 ? hour.uvIndex : undefined;
  const level =
    value == null ? 0 : Math.min(4, uvLimits.filter((limit) => Math.round(value) > limit).length);
  return { value, level, max: props.today?.uvIndexMax };
});

const moon = computed(() => {
  const { moonPhase, moonrise, moonset } = props.today ?? {};
  if (moonPhase == null && moonrise == null && moonset == null) return undefined;
  if (moonPhase == null) return { moonrise, moonset };
  const label = props.t('weatherApp.moonPhase' + (Math.round(moonPhase * 8) % 8));
  const waxing = moonPhase <= 0.5;
  const terminator = Math.cos(moonPhase * Math.PI * 2);
  const radius = Math.abs(terminator) * 20;
  const edge = waxing ? 1 : 0;
  const center = terminator >= 0 === waxing ? 0 : 1;
  const illuminated =
    moonPhase === 0 || moonPhase === 1
      ? undefined
      : `M24 4 A20 20 0 0 ${edge} 24 44 A${radius} 20 0 0 ${center} 24 4Z`;
  return { label, illuminated, moonrise, moonset };
});

function time(value?: number | null) {
  return value == null ? '—' : localTime(value, props.data.location, intlLocale(props.language));
}

function number(value: number | null | undefined, unit: string, digits = 0) {
  return value == null ? '—' : `${Number(value.toFixed(digits))}${unit === '%' ? '' : ' '}${unit}`;
}

const simpleMetrics = computed(() => {
  const { data, today, unit, t } = props;
  const diff = data.feelsLike == null ? undefined : data.feelsLike - data.temperature;
  const delta = diff == null ? undefined : Math.round(Math.abs(diff) * (unit === 'F' ? 1.8 : 1));
  return [
    {
      key: 'feels',
      label: 'widget.weather.feelsLike',
      icon: 'temperature',
      value: degrees(data.feelsLike, unit),
      caption: delta
        ? t(diff! < 0 ? 'weatherApp.feelsLower' : 'weatherApp.feelsHigher', { delta })
        : undefined,
    },
    {
      key: 'humidity',
      label: 'widget.weather.humidity',
      icon: 'droplet',
      value: number(data.humidity, '%'),
      caption:
        data.dewPoint == null
          ? undefined
          : t('weatherApp.dewPoint', { value: degrees(data.dewPoint, unit) }),
    },
    {
      key: 'rain',
      label: 'weatherApp.rainAmount',
      icon: 'droplet',
      value: number(data.precipitation, 'mm', 1),
      caption:
        today?.precipitation == null
          ? undefined
          : t('weatherApp.dailyRain', { value: number(today.precipitation, 'mm', 1) }),
    },
    {
      key: 'visibility',
      label: 'weatherApp.visibility',
      icon: 'sun-cloud',
      value: number(data.visibility == null ? null : data.visibility / 1000, 'km', 1),
    },
    {
      key: 'pressure',
      label: 'weatherApp.pressure',
      icon: 'temperature-range',
      value: number(data.seaLevelPressure ?? data.surfacePressure, 'hPa'),
      caption:
        data.seaLevelPressure != null
          ? t('weatherApp.seaLevel')
          : data.surfacePressure != null
            ? t('weatherApp.surfaceLevel')
            : undefined,
    },
    {
      key: 'cloud',
      label: 'weatherApp.cloudCover',
      icon: 'cloud',
      value: number(data.cloudCover, '%'),
    },
  ] satisfies { key: string; label: string; icon: UiIconName; value: string; caption?: string }[];
});
</script>

<template>
  <section class="weather-app-card weather-metric-aqi">
    <h3>
      <UiIcon name="wind" :size="15" /> {{ t('weatherApp.airQuality') }}
      <small v-if="aqi">{{ aqi.standard }} AQI</small>
    </h3>
    <div class="weather-metric-value">{{ airIndex ?? '—' }}</div>
    <strong v-if="aqi?.standard === 'US'" class="weather-metric-tier">{{
      t('widget.weather.aqiLevel' + aqiLevel)
    }}</strong>
    <div
      v-if="airPosition !== undefined"
      class="weather-metric-scale weather-aqi-scale"
      aria-hidden="true"
    >
      <i :style="{ left: `${airPosition}%` }" />
    </div>
    <p v-if="aqi" class="weather-metric-caption">
      PM2.5 {{ number(aqi.pm25, 'μg/m³', 1) }}
      <span class="weather-caption-gap">PM10 {{ number(aqi.pm10, 'μg/m³', 1) }}</span>
    </p>
    <p v-if="aqi?.stale" class="weather-metric-caption">
      {{ t('widget.weather.oldAir') }} ·
      {{
        t('widget.weather.updatedAt', {
          time: localTime(aqi.updatedAt, data.location, intlLocale(language), true),
        })
      }}
    </p>
  </section>

  <section class="weather-app-card weather-metric-wind">
    <h3><UiIcon name="wind" :size="15" /> {{ t('widget.weather.wind') }}</h3>
    <div class="weather-wind-content">
      <div>
        <div class="weather-metric-value">{{ wind }}</div>
        <p class="weather-metric-caption">{{ direction }}</p>
        <p class="weather-metric-caption">{{ number(data.windSpeed, 'm/s', 1) }}</p>
        <p v-if="data.windGusts != null" class="weather-metric-caption">
          {{ t('weatherApp.gusts', { value: number(data.windGusts, 'm/s', 1) }) }}
        </p>
      </div>
      <svg class="weather-compass" viewBox="0 0 90 90" aria-hidden="true">
        <circle
          cx="45"
          cy="45"
          r="34"
          fill="none"
          stroke="currentColor"
          stroke-opacity=".42"
          stroke-width="3"
          stroke-dasharray="1.4 3"
        />
        <g text-anchor="middle" fill="currentColor" font-size="10">
          <text x="45" y="22">{{ t('widget.weather.windDirection0') }}</text>
          <text x="70" y="49">{{ t('widget.weather.windDirection2') }}</text>
          <text x="45" y="75">{{ t('widget.weather.windDirection4') }}</text>
          <text x="20" y="49">{{ t('widget.weather.windDirection6') }}</text>
        </g>
        <path
          v-if="data.windDirection != null"
          :transform="`rotate(${data.windDirection + 180} 45 45)`"
          d="M45 31l-6 9 6-2v21m0-21 6 2-6-9"
          stroke="var(--weather-probability)"
          fill="none"
          stroke-linecap="round"
          stroke-linejoin="round"
          stroke-width="1.8"
        />
      </svg>
    </div>
  </section>

  <section class="weather-app-card weather-metric-sun">
    <h3><UiIcon name="sun" :size="15" /> {{ t('widget.weather.' + sunlight.event) }}</h3>
    <div class="weather-metric-value">{{ time(sunlight.upcoming) }}</div>
    <svg
      v-if="sunlight.progress != null"
      class="weather-sun-path"
      viewBox="0 0 160 52"
      aria-hidden="true"
    >
      <path d="M0 42h160" stroke="var(--weather-divider)" />
      <path
        d="M6 42Q80-25 154 42"
        stroke="var(--meowv-os-warning)"
        stroke-opacity=".8"
        stroke-width="2"
        fill="none"
      />
      <circle
        :cx="6 + sunlight.progress * 148"
        :cy="42 - 134 * sunlight.progress * (1 - sunlight.progress)"
        r="4.5"
        fill="var(--meowv-os-warning)"
      />
    </svg>
    <p class="weather-metric-caption">
      {{ t('widget.weather.sunrise') }} {{ time(sunlight.rise) }}
      <span class="weather-caption-gap"
        >{{ t('widget.weather.sunset') }} {{ time(sunlight.set) }}</span
      >
    </p>
  </section>

  <section class="weather-app-card weather-metric-uv">
    <h3><UiIcon name="sun" :size="15" /> {{ t('weatherApp.uv') }}</h3>
    <div class="weather-metric-value">{{ uv.value == null ? '—' : Math.round(uv.value) }}</div>
    <strong v-if="uv.value != null" class="weather-metric-tier">{{
      t('weatherApp.uvLevel' + uv.level)
    }}</strong>
    <div v-if="uv.value != null" class="weather-metric-scale weather-uv-scale" aria-hidden="true">
      <i :style="{ left: `${Math.max(0, Math.min(100, (uv.value / 12) * 100))}%` }" />
    </div>
    <p v-if="uv.max != null" class="weather-metric-caption">
      {{ t('weatherApp.uvMax', { value: Math.round(uv.max) }) }}
    </p>
  </section>

  <section
    v-for="metric in simpleMetrics"
    :key="metric.key"
    class="weather-app-card"
    :class="'weather-metric-' + metric.key"
  >
    <h3><UiIcon :name="metric.icon" :size="15" /> {{ t(metric.label) }}</h3>
    <div class="weather-metric-value">{{ metric.value }}</div>
    <p v-if="metric.caption" class="weather-metric-caption">{{ metric.caption }}</p>
  </section>
  <section v-if="moon" class="weather-app-card weather-metric-moon">
    <h3><UiIcon name="moon" :size="15" /> {{ t('weatherApp.moon') }}</h3>
    <div class="weather-moon-content">
      <div class="weather-metric-value">{{ moon.label ?? '—' }}</div>
      <svg v-if="moon.label" class="weather-moon-image" viewBox="0 0 48 48" aria-hidden="true">
        <circle
          cx="24"
          cy="24"
          r="20"
          fill="var(--weather-track)"
          stroke="var(--weather-divider)"
        />
        <path v-if="moon.illuminated" :d="moon.illuminated" fill="var(--weather-secondary)" />
      </svg>
    </div>
    <p class="weather-metric-caption">
      {{ t('weatherApp.moonrise') }} {{ time(moon.moonrise) }}
      <span class="weather-caption-gap"
        >{{ t('weatherApp.moonset') }} {{ time(moon.moonset) }}</span
      >
    </p>
  </section>
</template>

<style scoped>
.weather-metric-value {
  margin-top: 8px;
  font-size: clamp(23px, 3.5cqw, 30px);
  font-weight: 390;
  line-height: 1.18;
  letter-spacing: -0.035em;
}
.weather-metric-tier {
  font-size: var(--text-control-size);
  font-weight: 600;
}
.weather-metric-caption {
  margin-top: 7px;
  color: var(--weather-muted);
  font-size: var(--text-micro-size);
  line-height: 1.45;
  overflow-wrap: anywhere;
}
.weather-caption-gap {
  display: inline-block;
  margin-inline-start: 6px;
}
.weather-metric-scale {
  position: relative;
  height: 5px;
  margin-block: 12px 9px;
  border-radius: 99px;
}
.weather-metric-scale i {
  position: absolute;
  top: 50%;
  width: 8px;
  height: 8px;
  border: 1px solid var(--weather-ink);
  border-radius: 50%;
  background: var(--weather-card-fill);
  transform: translate(-50%, -50%);
}
.weather-aqi-scale {
  background: linear-gradient(
    90deg,
    #5acd8a 16.66%,
    #f0d876 16.66% 33.33%,
    #efad66 33.33% 50%,
    #ec747c 50% 66.66%,
    #b78fdd 66.66% 83.33%,
    #9d5376 83.33%
  );
}
.weather-uv-scale {
  background: linear-gradient(90deg, #76d7a0, #ecd66b 35%, #ef9466 60%, #f3759c 84%, #cb95ed);
}
.weather-wind-content {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 3px;
}
.weather-compass {
  flex: none;
  width: min(43%, 84px);
  color: var(--weather-muted);
}
.weather-sun-path {
  width: 100%;
  max-width: 190px;
  height: 44px;
  margin-top: 6px;
  overflow: visible;
}
.weather-moon-content {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.weather-moon-image {
  width: 42px;
  flex: none;
}
</style>
