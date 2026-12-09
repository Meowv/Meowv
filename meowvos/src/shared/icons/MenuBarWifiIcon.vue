<script setup lang="ts">
import { useId } from 'vue';

defineProps<{ offline: boolean }>();
const slashMask = useId();
</script>

<template>
  <svg viewBox="0 0 20 16" fill="none" aria-hidden="true" focusable="false">
    <mask
      v-if="offline"
      :id="slashMask"
      maskUnits="userSpaceOnUse"
      x="0"
      y="0"
      width="20"
      height="16"
    >
      <rect width="20" height="16" fill="white" />
      <path d="m4.2 2.1 11.6 11.8" stroke="black" stroke-width="4.2" stroke-linecap="round" />
    </mask>
    <g :mask="offline ? `url(#${slashMask})` : undefined">
      <path
        d="M2.25 5.25a12 12 0 0 1 15.5 0M5.3 8.9a7.3 7.3 0 0 1 9.4 0"
        stroke="currentColor"
        stroke-width="2.5"
        stroke-linecap="round"
      />
      <path
        d="M7.7 11.2a3.65 3.65 0 0 1 4.6 0 .65.65 0 0 1 0 .94l-1.62 1.58a.98.98 0 0 1-1.36 0L7.7 12.14a.65.65 0 0 1 0-.94Z"
        fill="currentColor"
      />
    </g>
    <path
      v-if="offline"
      d="m4.2 2.1 11.6 11.8"
      stroke="currentColor"
      stroke-width="1.8"
      stroke-linecap="round"
    />
  </svg>
</template>
