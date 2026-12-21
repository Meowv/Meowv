<script setup lang="ts">
import type { WidgetCardProps } from '../contract';
import ClockFace from './ClockFace.vue';
import { useClockNow } from './useClockNow';
import { useClockTime } from './useClockTime';

const props = defineProps<WidgetCardProps>();
const now = useClockNow(() => props.preview);
const { time, date, zoneLabel } = useClockTime(props, now);
</script>

<template>
  <div class="clock-widget" :class="`clock-widget--${size}`">
    <div class="clock-layout">
      <ClockFace
        :size="size"
        :hour="time.hour"
        :minute="time.minute"
        :second="time.second"
        :date="size === 'medium' ? date.compact : undefined"
        :zone-label="size === 'medium' ? zoneLabel : undefined"
      />
      <div v-if="size === 'small'" class="clock-readout">
        <time class="clock-digital-time" :datetime="time.digital">{{ time.digital }}</time>
        <span class="clock-digital-date" :title="date.full">{{ date.full }}</span>
        <span v-if="zoneLabel" class="clock-zone" :title="zoneLabel">{{ zoneLabel }}</span>
      </div>
      <time v-else class="sr-only" :datetime="now.toISOString()">
        {{ time.digital }} {{ date.full }} {{ zoneLabel }}
      </time>
    </div>
  </div>
</template>

<style scoped>
.clock-widget {
  --clock-face: light-dark(#f8f8fa, #292d35);
  --clock-number: light-dark(#202124, #f5f5f7);
  --clock-hour-tick: light-dark(#555860, #d1d5db);
  --clock-minute-tick: light-dark(#aeb2ba, #666d79);
  --clock-hand: light-dark(#24262b, #f5f5f7);
  --clock-second-hand: light-dark(#fa563d, #ff694f);
  --clock-secondary: light-dark(#636873, #b0b5bf);
  --clock-border: light-dark(#0000000a, #ffffff0a);
  width: 100%;
  height: 100%;
  overflow: hidden;
  container: clock / size;
  user-select: none;
}

.clock-layout {
  display: grid;
  place-items: center;
  width: 100%;
  height: 100%;
}

.clock-face {
  display: block;
  width: 88%;
  height: 88%;
  width: 88cqmin;
  height: 88cqmin;
}

.clock-widget--mini .clock-face {
  width: 90%;
  height: 90%;
  width: 90cqmin;
  height: 90cqmin;
}

.clock-widget--small .clock-layout {
  grid-template-columns: 45% minmax(0, 1fr);
  gap: 12px;
  gap: clamp(8px, 12cqh, 16px);
  padding-inline: 6%;
}

.clock-widget--small .clock-face {
  width: 100%;
  height: 80%;
  width: min(80cqh, 39.6cqw);
  height: min(80cqh, 39.6cqw);
}

.clock-readout {
  display: flex;
  flex-direction: column;
  justify-self: stretch;
  gap: 4px;
  min-width: 0;
}

.clock-digital-time {
  color: var(--clock-number);
  font-size: var(--text-display-size);
  font-size: clamp(18px, calc(min(32cqh, 16cqw) + var(--ui-text-step)), 32px);
  font-weight: var(--font-weight-medium);
  font-family: var(--font-numeric);
  font-variant-numeric: tabular-nums;
  letter-spacing: -0.035em;
  line-height: 1;
  white-space: nowrap;
}

.clock-digital-date,
.clock-zone {
  overflow: hidden;
  color: var(--clock-secondary);
  font-size: var(--text-caption-size);
  font-size: clamp(11px, calc(12cqh + var(--ui-text-step)), 13px);
  line-height: 1.3;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.clock-zone {
  display: none;
  font-size: var(--text-micro-size);
}

@container clock (min-width: 172px) and (min-height: 80px) {
  .clock-zone {
    display: block;
  }
}
</style>
