<script setup lang="ts">
import { computed } from 'vue';
import type { WidgetCardProps } from '../contract';
import { parseTargetDate } from '../runtime/dateTime';
import { useWidgetNow } from '../runtime/useWidgetNow';
import { calculateCountdown } from './countdownMath';

const props = defineProps<WidgetCardProps>();
const now = useWidgetNow(() => props.preview);
const config = computed(() =>
  props.item.widgetConfig?.widgetType === 'countdown' ? props.item.widgetConfig : undefined,
);
const sampleDuration = (19 * 86_400 + 18 * 3600 + 12 * 60 + 47) * 1000;
const target = computed(() =>
  props.preview ? now.value.getTime() + sampleDuration : parseTargetDate(config.value?.targetDate),
);
const countdown = computed(() => calculateCountdown(target.value, now.value.getTime()));
const statusKeys = {
  future: 'widget.countdown.toGo',
  reached: 'widget.countdown.reached',
  past: 'widget.countdown.passed',
  invalid: 'widget.countdown.invalid',
};
const eventName = computed(() => {
  if (props.preview) return props.t('widget.gallery.sampleEvent');
  const fallback =
    countdown.value.status === 'invalid' ? 'widget.countdown' : 'widget.countdown.unnamed';
  return config.value?.eventName?.trim() || props.t(fallback);
});
const units = computed(() => [
  { value: String(countdown.value.hours).padStart(2, '0'), key: 'widget.countdown.hours' },
  { value: String(countdown.value.minutes).padStart(2, '0'), key: 'widget.countdown.minutes' },
  { value: String(countdown.value.seconds).padStart(2, '0'), key: 'widget.countdown.seconds' },
]);
const clockText = computed(() => units.value.map(({ value }) => value).join(':'));
const invalid = computed(() => countdown.value.status === 'invalid');
const showCompactTime = computed(
  () => props.size === 'mini' && countdown.value.days === 0 && !invalid.value,
);
const dayStyles = computed(() => {
  const digits = String(countdown.value.days).length;
  return {
    '--day-scale': [1, 1, 0.95, 0.85, 0.72][digits - 1] ?? 3.5 / digits,
    '--day-number-width': digits * 0.66,
  };
});
</script>

<template>
  <div class="countdown-widget" :class="size" :data-countdown-status="countdown.status">
    <div class="countdown-layout">
      <div class="countdown-title" :title="eventName">{{ eventName }}</div>
      <div class="countdown-primary">
        <span v-if="showCompactTime" class="countdown-compact-time">{{ clockText }}</span>
        <div v-else class="countdown-days" :style="dayStyles">
          <span class="countdown-number">{{ invalid ? '–' : countdown.days }}</span>
          <span v-if="!invalid" class="countdown-unit">{{ t('widget.countdown.days') }}</span>
        </div>
      </div>
      <div v-if="!invalid && size === 'small'" class="countdown-time">{{ clockText }}</div>
      <div v-if="!invalid && size === 'medium'" class="countdown-time countdown-units">
        <div v-for="unit in units" :key="unit.key">
          <span>{{ unit.value }}</span>
          <small>{{ t(unit.key) }}</small>
        </div>
      </div>
      <div class="countdown-status">{{ t(statusKeys[countdown.status]) }}</div>
    </div>
  </div>
</template>

<style scoped>
.countdown-widget {
  inline-size: 100%;
  block-size: 100%;
  container-type: size;
  color: var(--text);
  font-family: var(--font-numeric);
  font-variant-numeric: tabular-nums;
  line-height: 1.2;
  user-select: none;
}

.countdown-layout {
  --day-size: clamp(26px, min(28cqw, 53cqh), 72px);
  --unit-size: clamp(10px, 7cqw, 17px);
  display: grid;
  block-size: 100%;
  align-items: center;
  text-align: center;
  padding: clamp(4px, 5cqh, 12px) clamp(4px, 6cqw, 16px);
}

.mini .countdown-layout {
  --day-size: clamp(20px, min(43cqw, 45cqh), 44px);
  --unit-size: clamp(9px, 13cqw, 12px);
  grid-template: 'title' auto 'primary' minmax(0, 1fr) 'status' auto / minmax(0, 1fr);
}

.small .countdown-layout {
  --day-size: clamp(22px, min(52cqw, 72cqh), 56px);
  --unit-size: clamp(10px, 6cqw, 14px);
  grid-template:
    '. .' minmax(0, 1fr)
    'primary title' auto
    'primary status' auto
    'primary time' auto
    '. .' minmax(0, 1fr)
    / minmax(0, 45fr) minmax(0, 55fr);
  column-gap: min(5cqw, 14px);
  row-gap: min(2cqh, 3px);
  text-align: start;
}

.medium .countdown-layout {
  grid-template:
    'title' minmax(0, 1fr)
    'primary' minmax(0, 2.1fr)
    'time' minmax(0, 1.45fr)
    'status' minmax(0, 1fr)
    / minmax(0, 1fr);
}

.medium[data-countdown-status='invalid'] .countdown-layout {
  grid-template-rows: minmax(0, 1fr) minmax(0, 2.1fr) 0 minmax(0, 1fr);
}

.countdown-title {
  grid-area: title;
  overflow: hidden;
  font-size: clamp(11px, 7cqw, 17px);
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.small .countdown-title {
  font-size: clamp(12px, 6.8cqw, 16px);
}

.mini .countdown-title {
  font-size: clamp(10px, 15cqw, 13px);
}

.countdown-primary {
  grid-area: primary;
  container-type: inline-size;
  text-align: center;
}

.countdown-days {
  display: flex;
  align-items: baseline;
  justify-content: center;
  gap: 2px;
  white-space: nowrap;
}

.countdown-number {
  font-size: min(
    calc(var(--day-size) * var(--day-scale) + var(--ui-text-step)),
    calc((100cqw - var(--unit-size) - 3px) / var(--day-number-width))
  );
  font-weight: var(--font-weight-medium);
  letter-spacing: -0.04em;
  line-height: 1;
}

.countdown-unit {
  color: var(--text-secondary);
  font-size: var(--unit-size);
}

.countdown-compact-time {
  font-size: clamp(9px, 19cqw, 22px);
  font-weight: var(--font-weight-medium);
  white-space: nowrap;
}

.countdown-time {
  grid-area: time;
  color: var(--text-secondary);
  font-size: clamp(11px, 6cqw, 15px);
  white-space: nowrap;
}

.countdown-units {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  justify-self: center;
  width: min(100%, 150px);
  font-size: clamp(18px, min(11cqw, 17cqh), 28px);
  font-weight: var(--font-weight-medium);
  line-height: 1;
}

.countdown-units small {
  display: block;
  margin-block-start: 3px;
  font-size: clamp(10px, 5cqw, 12px);
  font-weight: 400;
}

.countdown-status {
  grid-area: status;
  color: var(--text-secondary);
  font-size: clamp(10px, 5.7cqw, 13px);
}

[data-countdown-status='future'] .countdown-status {
  color: var(--meowv-os-warning);
}

.mini .countdown-status {
  font-size: clamp(9px, 13cqw, 11px);
}

.medium .countdown-status {
  justify-self: center;
  padding: 3px 9px;
  border-radius: 999px;
  background: var(--meowv-os-hover);
}

@media (prefers-reduced-motion: no-preference) {
  .countdown-status {
    transition: color 150ms ease;
  }
}
</style>
