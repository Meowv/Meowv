<script setup lang="ts">
import type { SystemIconName } from './types';
import UiIcon from './UiIcon.vue';

withDefaults(defineProps<{ name: SystemIconName; size?: number }>(), { size: 23 });
</script>

<template>
  <span
    v-if="name === 'preferences' || name === 'wallpaper'"
    :class="['system-tile', `system-tile--${name}`]"
    :style="{ width: `${size}px`, height: `${size}px` }"
  >
    <UiIcon :name="name === 'preferences' ? 'settings' : 'image'" :size="size * 0.75" />
  </span>
  <svg
    v-else
    :width="size"
    :height="size"
    viewBox="0 0 24 24"
    aria-hidden="true"
    focusable="false"
    class="system-symbol"
  >
    <template v-if="name === 'dock'">
      <rect x="1" y="1" width="22" height="22" rx="5" fill="#365a9e" />
      <rect x="4.5" y="5" width="15" height="13.5" rx="2" fill="#b2d0fd" />
      <rect x="6" y="13.5" width="12" height="3.5" rx="1.5" fill="#263e73" />
      <path d="M8 15.25h1m2.5 0h1m2.5 0h1" stroke="#fff" stroke-linecap="round" />
    </template>
    <template v-else-if="name === 'lock'">
      <rect x="1" y="1" width="22" height="22" rx="5" fill="#4a5a72" />
      <path
        d="M9 11V9.2a3 3 0 0 1 6 0V11"
        fill="none"
        stroke="#e8eef7"
        stroke-width="1.8"
        stroke-linecap="round"
      />
      <rect x="6.5" y="11" width="11" height="7.5" rx="2" fill="#e8eef7" />
      <circle cx="12" cy="14.6" r="1.1" fill="#4a5a72" />
    </template>
    <template v-else-if="name === 'stage'">
      <rect x="1" y="1" width="22" height="22" rx="5" fill="#6551a5" />
      <rect x="10" y="5" width="10" height="14" rx="1.5" fill="#e4dbff" />
      <path d="M5 6.5h2v4H5zm0 7h2v4H5z" fill="#afa1e3" />
    </template>
    <path
      v-else
      :d="
        name === 'window-close'
          ? 'M18 6 6 18M6 6l12 12'
          : name === 'window-minimize'
            ? 'M5 12h14'
            : 'M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7'
      "
      fill="none"
      stroke="currentColor"
      stroke-width="3"
      stroke-linecap="round"
      stroke-linejoin="round"
    />
  </svg>
</template>

<style scoped>
.system-tile {
  display: grid;
  place-items: center;
  flex: none;
  border-radius: 23%;
  color: #fff;
}
.system-tile--preferences {
  background: linear-gradient(155deg, #8996a4, #475361);
}
.system-tile--wallpaper {
  background: linear-gradient(155deg, #60c3e9, #246398);
}
.system-symbol {
  display: block;
  flex: none;
}
</style>
