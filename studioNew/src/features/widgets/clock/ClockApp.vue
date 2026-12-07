<script setup lang="ts">
import type { WidgetDetailProps } from '../contract';
import ClockWidget from './ClockWidget.vue';

defineProps<WidgetDetailProps>();
</script>

<template>
  <div class="clock-app">
    <ClockWidget :item="item" size="small" :time-zone="timeZone" :language="language" :t="t" />
  </div>
</template>

<style scoped>
.clock-app {
  display: grid;
  align-items: center;
  height: 100%;
  padding: 20px;
}
.clock-app > * {
  height: min(100%, 230px);
}
</style>
