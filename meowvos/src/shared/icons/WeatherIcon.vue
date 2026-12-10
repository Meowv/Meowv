<script setup lang="ts">
import type { WeatherIconName } from './types';

withDefaults(defineProps<{ name: WeatherIconName; size?: number | string }>(), { size: 32 });
</script>

<template>
  <svg
    :width="size"
    :height="size"
    viewBox="0 0 32 32"
    aria-hidden="true"
    focusable="false"
    class="meowv-os-weather-icon"
  >
    <g
      v-if="name === 'clear-day' || name === 'partly-cloudy'"
      :transform="name === 'partly-cloudy' ? 'translate(-1 -2)' : undefined"
    >
      <path
        d="M16 2v3m0 22v3M2 16h3m22 0h3M6.1 6.1l2.1 2.1m15.6 15.6 2.1 2.1m0-19.8-2.1 2.1M8.2 23.8l-2.1 2.1"
        stroke="#ffcb59"
        stroke-width="2"
        stroke-linecap="round"
      />
      <circle cx="16" cy="16" r="8" fill="#ffdc73" />
    </g>
    <g
      v-if="name === 'clear-night' || name === 'partly-cloudy-night'"
      :transform="name === 'partly-cloudy-night' ? 'translate(-3 -3) scale(.84)' : undefined"
    >
      <path
        d="M23.8 21.2A11.5 11.5 0 0 1 13 5 11.5 11.5 0 1 0 27 19.8a11.2 11.2 0 0 1-3.2 1.4Z"
        fill="#d8e6ff"
      />
      <path
        d="M23 4v6m-3-3h6m1 5v4m-2-2h4"
        stroke="#fdf1ac"
        stroke-width="1.4"
        stroke-linecap="round"
      />
    </g>
    <template v-if="name === 'thermometer'">
      <path d="M13 18.4V7a3 3 0 0 1 6 0v11.4a6 6 0 1 1-6 0Z" fill="#dce9fa" />
      <path d="M16 11v12" stroke="#ff8574" stroke-width="2" stroke-linecap="round" />
      <circle cx="16" cy="23" r="3.4" fill="#ff8574" />
    </template>
    <g
      v-else-if="name === 'unknown'"
      fill="none"
      stroke="#d8e6ff"
      stroke-width="2"
      stroke-linecap="round"
    >
      <circle cx="16" cy="16" r="11" />
      <path d="M12.5 12.5a3.5 3.5 0 1 1 5 3.2C16 16.5 16 17 16 18m0 3h.01" />
    </g>
    <g
      v-else-if="name !== 'clear-day' && name !== 'clear-night'"
      :transform="
        name === 'partly-cloudy' || name === 'partly-cloudy-night' ? 'translate(2 4)' : undefined
      "
    >
      <path d="M8 21a5.5 5.5 0 1 1 .8-11 8 8 0 0 1 15 1.5 4.8 4.8 0 0 1 .2 9.5Z" fill="#e3effc" />
      <path
        d="M8 21a5.5 5.5 0 0 1-5-3 10 10 0 0 0 5 1h16a6 6 0 0 0 4.5-2A4.8 4.8 0 0 1 24 21Z"
        fill="#a6c5ea"
      />
      <path
        v-if="name === 'fog'"
        d="M6 24h20M10 28h12"
        stroke="#d8e8f6"
        stroke-width="2"
        stroke-linecap="round"
      />
      <path
        v-if="name === 'drizzle' || name === 'rain' || name === 'sleet' || name === 'freezing-rain'"
        :d="name === 'drizzle' ? 'm12 24-1 2m7-2-1 2m7-2-1 2' : 'm11 24-2 4m9-4-2 4m9-4-2 4'"
        stroke="#81d4ff"
        stroke-width="2"
        stroke-linecap="round"
      />
      <path
        v-if="name === 'snow' || name === 'sleet'"
        :d="name === 'snow' ? 'M11 25h.1m4 4h.1m4-4h.1m4 4h.1' : 'M12 30h.1m7 0h.1m7 0h.1'"
        stroke="#e6f7ff"
        stroke-width="2.4"
        stroke-linecap="round"
      />
      <path
        v-if="name === 'freezing-rain'"
        d="M13 29h5m-2.5-2.5v5"
        stroke="#e1f4ff"
        stroke-width="1.3"
        stroke-linecap="round"
      />
      <path v-if="name === 'thunderstorm'" d="m17 18-6 8h5l-1 5 7-9h-5l2-4Z" fill="#ffcd5e" />
    </g>
  </svg>
</template>

<style scoped>
.meowv-os-weather-icon {
  display: block;
  flex: none;
}
</style>
