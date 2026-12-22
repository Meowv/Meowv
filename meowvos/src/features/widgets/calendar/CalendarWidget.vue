<script setup lang="ts">
import { computed, shallowRef, watch } from 'vue';
import { intlLocale } from '@/i18n';
import type { WidgetCardProps } from '../contract';
import { calendarDateKey, calendarMonth, calendarWeekdays } from './calendarDates';
import { useCalendarToday } from './useCalendarToday';
import './calendar.css';

const props = defineProps<WidgetCardProps>();
const today = useCalendarToday(() => props.timeZone);
const data = shallowRef<typeof import('./calendar')>();
const locale = computed(() => intlLocale(props.language));
const chinese = computed(() => locale.value.startsWith('zh'));
const variant = computed(() =>
  props.item.widgetConfig?.widgetType === 'calendar' ? props.item.widgetConfig.variant : undefined,
);

watch(
  () => props.size,
  (size) => {
    // The date can paint before the lunar calendar is loaded. All cards share the module.
    if (size !== 'mini' && !data.value) {
      void import('./calendar').then(
        (calendar) => {
          data.value = calendar;
        },
        () => undefined,
      );
    }
  },
  { immediate: true },
);

const weekday = computed(() => today.value.toLocaleDateString(locale.value, { weekday: 'short' }));
const month = computed(() => today.value.toLocaleDateString(locale.value, { month: 'short' }));
const yearMonth = computed(() =>
  today.value.toLocaleDateString(locale.value, { year: 'numeric', month: 'long' }),
);
const weekdays = computed(() => calendarWeekdays(locale.value));
const lunar = computed(() => data.value?.lunarLabel(today.value, chinese.value));
const cells = computed(() => {
  const current = today.value;
  const todayKey = calendarDateKey(current);
  return calendarMonth(current).map((day) => {
    const event = day.inMonth ? data.value?.calendarEvents(day.date)[0] : undefined;
    return {
      ...day,
      today: day.key === todayKey,
      event: event?.name[chinese.value ? 0 : 1],
    };
  });
});
</script>

<template>
  <div
    class="calendar-card calendar-colors"
    :data-calendar-card="size === 'medium' ? (variant === 'date' ? 'date' : 'month') : size"
  >
    <div v-if="size === 'mini'" class="calendar-mini meowv-os-widget-glass">
      <span class="calendar-weekday">{{ weekday }}</span>
      <span class="calendar-number">{{ today.getDate() }}</span>
    </div>

    <div v-else-if="size === 'small'" class="calendar-small">
      <div class="calendar-small-day">
        <span class="calendar-number">{{ today.getDate() }}</span>
        <span class="calendar-weekday">{{ weekday }}</span>
      </div>
      <div class="calendar-small-copy" :lang="language">
        <strong>{{ yearMonth }}</strong>
        <span>{{ lunar && chinese ? t('widget.calendar.lunar', { date: lunar }) : lunar }}</span>
      </div>
    </div>

    <div v-else-if="variant === 'date'" class="calendar-date-card">
      <div class="calendar-date-title">
        <span class="calendar-weekday">{{ weekday }}</span><span>{{ month }}</span>
      </div>
      <div class="calendar-date-day">
        <span class="calendar-number">{{ today.getDate() }}</span>
        <span v-if="lunar" class="calendar-date-lunar" :lang="language">{{ lunar }}</span>
      </div>
    </div>

    <div v-else class="calendar-month-card">
      <div class="calendar-month-title" :lang="language">
        <strong>{{ month }}</strong><span v-if="lunar">{{ lunar }}</span>
      </div>
      <div class="calendar-card-week">
        <span v-for="(name, index) in weekdays" :key="index" :class="{ weekend: index >= 5 }">{{
          name
        }}</span>
      </div>
      <div class="calendar-card-days" :style="{ '--calendar-rows': cells.length / 7 }">
        <div
          v-for="cell in cells"
          :key="cell.key"
          :class="{ weekend: cell.weekend }"
          :title="cell.event"
          :aria-current="cell.today ? 'date' : undefined"
        >
          <span
            v-if="cell.inMonth"
            :class="{ 'current-day': cell.today, 'has-event': cell.event && !cell.today }"
            >{{ cell.number }}</span
          >
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.calendar-card {
  container-type: size;
  display: grid;
  width: 100%;
  height: 100%;
  min-width: 0;
  min-height: 0;
  user-select: none;
  font-variant-numeric: tabular-nums;
}
.calendar-mini {
  position: relative;
  isolation: isolate;
  overflow: hidden;
  place-self: center;
  display: grid;
  place-content: center;
  justify-items: center;
  gap: 4cqmin;
  width: 100cqmin;
  height: 100cqmin;
  border-radius: 22cqmin;
  line-height: 1;
}
.calendar-weekday {
  color: var(--calendar-accent);
  font-weight: var(--font-weight-semibold);
}
.calendar-mini .calendar-weekday {
  font-size: 19cqmin;
}
.calendar-number {
  line-height: 0.96;
  font-family: var(--font-numeric);
  letter-spacing: -0.045em;
  padding-inline-end: 0.045em;
}
.calendar-mini .calendar-number {
  font-size: 57cqmin;
  font-weight: var(--font-weight-medium);
}
.calendar-small {
  display: grid;
  grid-template-columns: 37% minmax(0, 1fr);
  align-items: center;
  padding-inline: 5cqw;
}
.calendar-small-day {
  display: grid;
  justify-items: center;
  gap: 2cqh;
  padding-inline-end: 4cqw;
}
.calendar-small .calendar-number {
  font-size: min(56cqh, 24cqw);
  font-weight: var(--font-weight-medium);
}
.calendar-small .calendar-weekday {
  font-size: min(18cqh, 8cqw);
}
.calendar-small-copy {
  display: grid;
  gap: 5cqh;
  min-width: 0;
  padding-inline-start: 6cqw;
  border-inline-start: 1px solid var(--calendar-divider);
}
.calendar-small-copy strong {
  font-size: min(22cqh, 7.6cqw);
  font-weight: var(--font-weight-medium);
}
.calendar-small-copy:not(:lang(zh)) strong {
  font-size: min(20cqh, 6cqw);
}
.calendar-small-copy span {
  font-size: min(16cqh, 6cqw);
}
.calendar-small-copy > *,
.calendar-month-title > span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.calendar-small-copy span,
.calendar-date-title,
.calendar-month-title span {
  color: var(--calendar-secondary);
}
.calendar-date-card {
  display: grid;
  place-content: center;
  justify-items: center;
  gap: 4cqmin;
}
.calendar-date-title {
  display: flex;
  gap: 0.4em;
  font-size: 12cqmin;
  font-weight: var(--font-weight-medium);
  line-height: 1.2;
}
.calendar-date-day {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6cqmin;
}
.calendar-date-day .calendar-number {
  font-size: 52cqmin;
  font-weight: var(--font-weight-semibold);
}
.calendar-date-lunar {
  writing-mode: vertical-rl;
  text-orientation: upright;
  color: var(--calendar-secondary);
  font-size: 8cqmin;
  font-weight: var(--font-weight-medium);
  letter-spacing: 0.08em;
  line-height: 1.1;
}
.calendar-date-lunar:not(:lang(zh)) {
  text-orientation: mixed;
  font-size: 6cqmin;
  letter-spacing: normal;
  max-inline-size: 52cqmin;
  text-align: center;
  text-wrap: balance;
}
.calendar-month-card {
  display: grid;
  min-width: 0;
  grid-template-columns: minmax(0, 1fr);
  grid-template-rows: auto auto minmax(0, 1fr);
  padding: 7cqmin 8cqw 6cqmin;
  gap: 1.6cqmin;
}
.calendar-month-title {
  display: flex;
  align-items: center;
  gap: 0.55em;
  font-size: 7.2cqmin;
  line-height: 1.15;
}
.calendar-month-title strong {
  color: var(--calendar-accent);
  flex: none;
  font-size: 8.6cqmin;
  font-weight: var(--font-weight-semibold);
}
.calendar-month-title span {
  padding-inline-start: 0.55em;
  border-inline-start: 1px solid var(--calendar-divider);
}
.calendar-month-title:not(:lang(zh)) span {
  font-size: min(6.5cqmin, 4.8cqw);
}
.calendar-small-copy:not(:lang(zh)) span {
  white-space: normal;
  text-wrap: balance;
  line-height: 1.15;
}
.calendar-card-week,
.calendar-card-days {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  text-align: center;
}
.calendar-card-week {
  color: var(--calendar-secondary);
  font-size: 6.3cqmin;
  font-weight: var(--font-weight-medium);
  line-height: 1.3;
}
.calendar-card-days {
  grid-template-rows: repeat(var(--calendar-rows), minmax(0, 1fr));
  font-family: var(--font-numeric);
  font-size: 7.2cqmin;
  font-weight: var(--font-weight-medium);
  line-height: 1;
}
.calendar-card-days > div {
  display: grid;
  place-items: center;
  min-height: 0;
}
.calendar-card-days span {
  position: relative;
  display: grid;
  place-items: center;
  width: min(11.5cqmin, 11cqw, calc(64cqh / var(--calendar-rows)));
  aspect-ratio: 1;
}
.calendar-card-days .current-day {
  border-radius: 50%;
  font-weight: var(--font-weight-semibold);
  background: var(--calendar-today);
  color: var(--calendar-today-ink);
}
.calendar-card-days .has-event::after {
  position: absolute;
  top: calc(50% + 0.55em);
  width: max(2px, 1.35cqmin);
  aspect-ratio: 1;
  border-radius: 50%;
  background: var(--calendar-accent);
  content: '';
}
.weekend {
  color: var(--calendar-weekend);
}
</style>
