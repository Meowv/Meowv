<script setup lang="ts">
import { computed } from 'vue';
import { calendarEvents } from './calendar';
import { calendarMonth } from './calendarDates';
import type { HolidayEvent } from './holidays/types';

const props = defineProps<{
  year: number;
  today: Date;
  todayKey: string;
  cursorKey: string;
  weekdays: readonly string[];
  months: readonly string[];
  dateLabel: (date: Date) => string;
  holidays: ReadonlyMap<string, HolidayEvent>;
}>();

const emit = defineEmits<{
  month: [month: number];
  day: [date: Date];
  navigate: [date: Date, event: KeyboardEvent];
}>();

const yearMonths = computed(() =>
  props.months.map((label, month) => ({
    label,
    month,
    current: props.year === props.today.getFullYear() && month === props.today.getMonth(),
    days: calendarMonth(new Date(props.year, month, 1)).map((day) => ({
      ...day,
      marked: day.inMonth && (props.holidays.has(day.key) || calendarEvents(day.date).length > 0),
    })),
  })),
);
</script>

<template>
  <div class="calendar-year" data-calendar-year>
    <section v-for="{ label, month, current, days } in yearMonths" :key="month" class="year-month">
      <h3>
        <button
          type="button"
          class="year-month-title"
          :class="{ 'current-month': current }"
          @click="emit('month', month)"
        >
          {{ label }}
        </button>
      </h3>
      <div class="year-grid">
        <span
          v-for="(day, index) in weekdays"
          :key="index"
          class="year-weekday"
          :class="{ weekend: index >= 5 }"
          >{{ day }}</span
        >
        <div v-for="day in days" :key="day.key" class="year-cell">
          <button
            v-if="day.inMonth"
            type="button"
            class="year-day"
            :class="{
              weekend: day.weekend,
              'current-day': day.key === todayKey,
              marked: day.marked,
            }"
            :aria-current="day.key === todayKey ? 'date' : undefined"
            :aria-label="dateLabel(day.date)"
            :data-calendar-day="day.key"
            :tabindex="day.key === cursorKey ? 0 : -1"
            @keydown="emit('navigate', day.date, $event)"
            @click="emit('day', day.date)"
          >
            <span class="calendar-day-number">{{ day.number }}</span>
          </button>
        </div>
      </div>
    </section>
  </div>
</template>

<style scoped>
.calendar-year {
  --year-columns: 3;
  --year-rows: 4;
  --year-padding: clamp(5px, 1.6cqh, 14px);
  --year-row-gap: clamp(4px, 2cqh, 13px);
  --year-heading-height: clamp(13px, 3.5cqh, 23px);
  --year-weekday-height: clamp(10px, 2.65cqh, 17px);
  --year-day-height: calc(
    (
        100cqh - 2 * var(--year-padding) - (var(--year-rows) - 1) * var(--year-row-gap) -
          var(--year-rows) * (var(--year-heading-height) + var(--year-weekday-height))
      ) /
      (6 * var(--year-rows))
  );
  --calendar-day-marker: clamp(8px, calc(var(--year-day-height) - 1.5px), 22px);
  display: grid;
  height: 100%;
  min-height: 0;
  grid-template-columns: repeat(var(--year-columns), minmax(0, 1fr));
  grid-template-rows: repeat(var(--year-rows), minmax(0, 1fr));
  gap: var(--year-row-gap) clamp(5px, 2cqw, 24px);
  padding: var(--year-padding) clamp(6px, 1.6cqw, 20px);
}
.year-month {
  display: grid;
  grid-template-rows: var(--year-heading-height) minmax(0, 1fr);
  width: 100%;
  max-width: 228px;
  max-height: 206px;
  min-width: 0;
  min-height: 0;
  place-self: stretch center;
}
.year-month-title {
  display: block;
  height: 100%;
  border-radius: 5px;
  padding-inline: 3px;
  font-size: clamp(11px, calc(var(--year-day-height) * 0.74), 16px);
  font-weight: 600;
  line-height: 1;
}
.current-month {
  color: var(--calendar-accent);
}
.year-grid {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  grid-template-rows: var(--year-weekday-height) repeat(6, minmax(0, 1fr));
}
.year-weekday {
  display: grid;
  place-items: center;
  color: var(--calendar-secondary);
  font-size: clamp(9px, calc(var(--year-day-height) * 0.65), 11px);
  line-height: 1;
}
.year-cell {
  display: grid;
  min-height: 0;
}
.year-day {
  position: relative;
  display: grid;
  place-items: center;
  width: 100%;
  min-width: 0;
  min-height: 0;
  border-radius: 4px;
  font-size: clamp(8px, calc(var(--year-day-height) * 0.72), 13px);
  font-weight: 500;
  line-height: 1;
}
.year-day:hover,
.year-month-title:hover {
  background: var(--calendar-app-hover);
}
.year-day:focus-visible {
  outline-offset: -1px;
}
.weekend {
  color: var(--calendar-weekend);
}
.marked:not(.current-day)::after {
  position: absolute;
  inset-block-end: 0;
  inline-size: clamp(2px, calc(var(--year-day-height) * 0.13), 3px);
  aspect-ratio: 1;
  border-radius: 50%;
  background: var(--calendar-accent);
  content: '';
}
@container calendar-viewport (min-width: 540px) {
  .calendar-year {
    --year-columns: 4;
    --year-rows: 3;
  }
}
@container calendar-viewport (min-width: 540px) and (max-height: 355px) {
  .calendar-year {
    --year-columns: 6;
    --year-rows: 2;
  }
}
@container calendar-viewport (max-height: 390px) {
  .calendar-year {
    --year-padding: 4px;
    --year-row-gap: 4px;
    --year-heading-height: 14px;
    --year-weekday-height: 11px;
  }
}
@container calendar-viewport (max-height: 200px) or ((max-width: 539px) and (max-height: 355px)) {
  .calendar-year {
    --year-padding: 2px;
    --year-row-gap: 2px;
    --year-heading-height: 11px;
    --year-weekday-height: 9px;
  }
  .marked:not(.current-day)::after {
    inset-inline-end: 0;
  }
}
</style>
