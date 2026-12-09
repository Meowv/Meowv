<script setup lang="ts">
import { computed, useId } from 'vue';

const props = withDefaults(
  defineProps<{
    level: number;
    charging: boolean;
    showPercentage?: boolean;
    monochrome?: boolean;
  }>(),
  { showPercentage: true },
);
const fraction = computed(() => Math.min(1, Math.max(0, props.level)));
const bodyClip = useId();
</script>

<template>
  <svg viewBox="0 0 29 16" aria-hidden="true" focusable="false">
    <template v-if="monochrome">
      <clipPath :id="bodyClip">
        <rect x="0.75" y="1.25" width="25.5" height="13.5" rx="4.5" />
      </clipPath>
      <g :clip-path="`url(#${bodyClip})`" fill="currentColor">
        <rect x="0.75" y="1.25" width="25.5" height="13.5" opacity="0.24" />
        <rect x="0.75" y="1.25" :width="25.5 * fraction" height="13.5" opacity="0.4" />
      </g>
      <path d="M27.25 5.65a2.5 2.5 0 0 1 0 4.7Z" fill="currentColor" opacity="0.36" />
    </template>
    <template v-else>
      <rect x="1" y="2.25" width="24" height="11.5" rx="2.75" fill="none" stroke="currentColor" />
      <path d="M27 5.5v5c2-1 2-4 0-5" fill="currentColor" opacity="0.85" />
      <rect
        x="2.6"
        y="3.85"
        :width="20.8 * fraction"
        height="8.3"
        rx="1.25"
        :fill="fraction < 0.2 ? 'var(--meowv-os-danger)' : 'currentColor'"
        :opacity="showPercentage || charging ? 0.27 : 1"
      />
    </template>
    <text
      v-if="showPercentage"
      :x="charging ? 10 : 13.5"
      :y="monochrome ? 11.5 : 10.65"
      fill="currentColor"
      text-anchor="middle"
      :font-family="monochrome ? 'system-ui, sans-serif' : undefined"
      :font-size="monochrome ? (charging ? 9 : 10.5) : 8"
      :font-weight="monochrome ? 600 : 700"
      style="font-variant-numeric: tabular-nums"
    >
      {{ Math.round(fraction * 100) }}
    </text>
    <path
      v-if="charging"
      :transform="showPercentage ? 'translate(13 1) scale(.8 .875)' : undefined"
      d="m14.5 3.5-4.3 5.1h2.5l-.5 3.9 3.7-5.6h-2.1z"
      fill="currentColor"
    />
  </svg>
</template>
