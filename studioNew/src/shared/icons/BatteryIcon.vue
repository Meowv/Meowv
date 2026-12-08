<script setup lang="ts">
import { computed } from 'vue';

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
</script>

<template>
  <svg viewBox="0 0 29 16" aria-hidden="true" focusable="false">
    <rect x="1" y="2.25" width="24" height="11.5" rx="2.75" fill="none" stroke="currentColor" />
    <path d="M27 5.5v5c2-1 2-4 0-5" fill="currentColor" :opacity="monochrome ? 1 : 0.85" />
    <rect
      v-if="!monochrome"
      x="2.6"
      y="3.85"
      :width="20.8 * fraction"
      height="8.3"
      rx="1.25"
      :fill="fraction < 0.2 ? 'var(--studio-danger)' : 'currentColor'"
      :opacity="showPercentage || charging ? 0.27 : 1"
    />
    <text
      v-if="showPercentage"
      :x="charging ? 11 : 13"
      y="10.65"
      fill="currentColor"
      text-anchor="middle"
      font-size="8"
      font-weight="700"
      style="font-variant-numeric: tabular-nums"
    >
      {{ Math.round(fraction * 100) }}
    </text>
    <path
      v-if="charging"
      :transform="showPercentage ? 'translate(7)' : undefined"
      d="m14.5 3.5-4.3 5.1h2.5l-.5 3.9 3.7-5.6h-2.1z"
      fill="currentColor"
    />
  </svg>
</template>
