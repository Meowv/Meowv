<script setup lang="ts">
import { computed } from 'vue';
import type { Translate } from '@/i18n';
import ClockFace from '../ClockFace.vue';
import { clockHands } from '../services/clockFormatter';
import type { LocalClockReading, WorldClockReading } from '../types';

const props = defineProps<{
  reading: LocalClockReading | WorldClockReading;
  /** 纵向堆叠布局：窗口过窄时表盘改为按宽度缩放。 */
  stacked?: boolean;
  t: Translate;
}>();

const city = computed(() => ('city' in props.reading ? props.reading.city : undefined));
const hands = computed(() => clockHands(props.reading));
</script>

<template>
  <div class="local-clock" :data-stacked="stacked ? '' : undefined">
    <div class="local-clock-label">
      <span aria-live="polite">{{ city ?? t('clockApp.local') }}</span>
    </div>
    <div class="local-clock-face">
      <ClockFace size="medium" :hour="hands.hour" :minute="hands.minute" :second="hands.second" />
    </div>
    <time class="local-clock-time" :datetime="reading.time">{{ reading.time }}</time>
    <p class="local-clock-date">{{ reading.date }}</p>
    <p
      class="local-clock-zone"
      :title="'zoneLabel' in reading ? reading.zoneLabel : reading.timezone"
    >
      <span class="local-clock-zone-name">{{ reading.timezone }}</span>
      <span aria-hidden="true">·</span>
      <span>{{ reading.offset }}</span>
    </p>
    <slot />
  </div>
</template>

<style scoped>
.local-clock {
  --local-clock-text: 206px;
  --local-clock-face: clamp(120px, min(100cqw, 100cqh - var(--local-clock-text)), 340px);
  display: flex;
  width: 100%;
  height: 100%;
  min-height: 0;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 4px 8px 2px;
  container-type: size;
}

.local-clock[data-stacked] {
  --local-clock-face: clamp(132px, 52cqw, 208px);
  height: auto;
  gap: 4px;
  container-type: inline-size;
}

.local-clock-label {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 28px;
  max-width: 100%;
  color: var(--text-secondary);
  font-size: var(--text-body-size);
  font-weight: 600;
}
.local-clock-label span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.local-clock-face {
  display: grid;
  flex: none;
  place-items: center;
  width: var(--local-clock-face);
  height: var(--local-clock-face);
}

.local-clock-face :deep(.clock-face) {
  display: block;
  width: 100%;
  height: 100%;
}

.local-clock-time {
  flex: none;
  color: var(--text);
  font-size: clamp(26px, calc(9.4cqw + var(--ui-text-step)), 46px);
  font-variant-numeric: tabular-nums;
  font-weight: var(--font-weight-medium);
  letter-spacing: -0.02em;
  line-height: var(--leading-display);
  white-space: nowrap;
}

.local-clock-date {
  flex: none;
  margin: 0;
  color: var(--text-secondary);
  font-size: clamp(12px, 3.4cqw, 15px);
  font-variant-numeric: tabular-nums;
  line-height: 1.35;
  white-space: nowrap;
}

.local-clock-zone {
  display: flex;
  flex: none;
  align-items: center;
  gap: 5px;
  max-width: 100%;
  margin: 0;
  color: var(--text-muted);
  font-size: clamp(11px, 2.9cqw, 12px);
  font-variant-numeric: tabular-nums;
  line-height: 1.3;
}

.local-clock-zone-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>
