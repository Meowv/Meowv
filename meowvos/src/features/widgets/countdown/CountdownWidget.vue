<script setup lang="ts">
import { computed } from 'vue';
import type { WidgetCardProps } from '../contract';
import { parseTargetDate } from '../runtime/dateTime';
import { useWidgetNow } from '../runtime/useWidgetNow';
import { scheduledCountdown } from './schedule';
import { cardStyle } from './appearance';
import { useCountdownPhoto } from './photo';

const props = defineProps<WidgetCardProps & { photoPreview?: string }>();
const now = useWidgetNow(() => props.preview);
const config = computed(() =>
  props.item.widgetConfig?.widgetType === 'countdown' ? props.item.widgetConfig : undefined,
);
const sampleDuration = (19 * 86_400 + 18 * 3600 + 12 * 60 + 47) * 1000;
const target = computed(() =>
  props.preview ? now.value.getTime() + sampleDuration : parseTargetDate(config.value?.targetDate),
);
const countdown = computed(() =>
  scheduledCountdown(target.value, now.value.getTime(), config.value, props.timeZone),
);
const photo = useCountdownPhoto(() =>
  props.photoPreview === undefined ? config.value?.photoId : undefined,
);
const appearance = computed(() => config.value?.appearance ?? 'classic');
const calendar = computed(() => config.value?.countMode === 'calendar');
const showClock = computed(
  () => !calendar.value && appearance.value !== 'minimal' && config.value?.clockDisplay !== 'hide',
);
const style = computed(() =>
  cardStyle(config.value?.background, props.photoPreview || photo.value),
);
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
  () => showClock.value && props.size === 'mini' && countdown.value.days === 0 && !invalid.value,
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
  <div
    class="countdown-widget"
    :class="[size, 'style-' + appearance, { 'no-clock': !showClock }]"
    :style="style"
    :data-countdown-status="countdown.status"
  >
    <div class="countdown-layout">
      <div class="countdown-title" :title="eventName">
        <span v-if="config?.emoji">{{ config.emoji }} </span>{{ eventName }}
      </div>
      <div class="countdown-primary">
        <svg
          v-if="appearance === 'ring'"
          class="progress-ring"
          viewBox="0 0 100 100"
          aria-hidden="true"
        >
          <circle cx="50" cy="50" r="46" opacity=".17" />
          <circle
            cx="50"
            cy="50"
            r="46"
            pathLength="100"
            :stroke-dasharray="countdown.progress * 100 + ' 100'"
            stroke-linecap="round"
          />
        </svg>
        <span v-if="showCompactTime" :key="clockText" class="countdown-compact-time">{{
          clockText
        }}</span>
        <div v-else class="countdown-days" :style="dayStyles">
          <span :key="countdown.days" class="countdown-number">{{
            invalid ? '–' : countdown.days
          }}</span>
          <span v-if="!invalid" class="countdown-unit">{{ t('widget.countdown.days') }}</span>
        </div>
      </div>
      <div v-if="!invalid && showClock && size === 'small'" class="countdown-time">
        <span :key="clockText">{{ clockText }}</span>
      </div>
      <div v-if="!invalid && showClock && size === 'medium'" class="countdown-time countdown-units">
        <div v-for="unit in units" :key="unit.key">
          <span :key="unit.value">{{ unit.value }}</span>
          <small>{{ t(unit.key) }}</small>
        </div>
      </div>
      <div class="countdown-status">
        {{
          invalid
            ? t(statusKeys.invalid)
            : config?.message?.trim() ||
              t(
                calendar && countdown.status === 'reached'
                  ? 'widget.countdown.today'
                  : statusKeys[countdown.status],
              )
        }}
      </div>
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
  color: var(--meowv-os-accent);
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

.countdown-widget {
  overflow: hidden;
  border-radius: inherit;
}
.countdown-status {
  max-width: 100%;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.medium.no-clock .countdown-layout {
  grid-template-rows: auto minmax(0, 1fr) 0 auto;
}
.small.no-clock .countdown-layout {
  row-gap: 2px;
}
.style-minimal .countdown-number {
  font-weight: 300;
  letter-spacing: -0.065em;
}
.style-minimal.medium .countdown-layout {
  --day-size: min(45cqw, 56cqh);
}
.style-flip .countdown-number,
.style-flip .countdown-time span,
.style-flip .countdown-compact-time {
  display: inline-block;
  background: linear-gradient(#22283c 49%, #080b15 49% 51%, #30364a 51%);
  color: white;
  border-radius: 0.14em;
  padding: 0.05em 0.1em;
  box-shadow: 0 2px 2px #0002;
}
.style-flip .countdown-number {
  max-width: 100%;
  font-size: min(
    calc(var(--day-size) * var(--day-scale) * 0.86),
    calc((100cqw - var(--unit-size) - 4px) / (var(--day-number-width) + 0.23))
  );
}
@media (prefers-reduced-motion: no-preference) {
  .style-flip .countdown-number,
  .style-flip .countdown-compact-time,
  .style-flip .countdown-time span {
    animation: turn 0.32s ease-out;
  }
  @keyframes turn {
    from {
      transform: perspective(180px) rotateX(-78deg);
    }
    to {
      transform: perspective(180px) rotateX(0);
    }
  }
}
.style-ring .countdown-primary {
  position: relative;
  height: 100%;
  display: grid;
  place-items: center;
  container-type: size;
}
.progress-ring {
  position: absolute;
  width: 100%;
  height: 100%;
  fill: none;
  stroke: var(--meowv-os-accent);
  stroke-width: 5;
  transform: rotate(-90deg);
}
.style-ring .countdown-number {
  font-size: min(43cqmin, calc((80cqmin - var(--unit-size)) / var(--day-number-width)));
}
.style-ring .countdown-compact-time {
  font-size: 16cqmin;
}
.style-ring.medium .countdown-layout {
  grid-template-rows: auto minmax(0, 1fr) auto auto;
  gap: 3px;
}
.style-ring.medium .countdown-units {
  font-size: clamp(12px, 8cqh, 18px);
}
.style-ring.medium .countdown-units small {
  display: inline;
  margin-left: 1px;
}
.style-ring.small .countdown-primary {
  grid-row: 1/-1;
}
.style-ring.mini .countdown-layout {
  padding: 3px;
}
.style-ring .countdown-unit {
  font-size: min(18cqmin, 13px);
}
</style>
