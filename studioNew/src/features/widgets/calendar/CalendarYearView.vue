<script setup lang="ts">
import { computed } from 'vue';
import { calendarEvents } from './calendar';
import { calendarMonth } from './calendarDates';
import type { HolidayEvent } from './holidays/types';

const props = defineProps<{
  year: number;
  today: Date;
  todayKey: string;
  weekdays: readonly string[];
  months: readonly string[];
  dateLabel: (date: Date) => string;
  holidays: ReadonlyMap<string, HolidayEvent>;
}>();

const emit = defineEmits<{
  month: [month: number];
  day: [date: Date];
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
            @click="emit('day', day.date)"
          >
            {{ day.number }}
          </button>
        </div>
      </div>
    </section>
  </div>
</template>

<style scoped>
.calendar-year {
  --year-heading-height: 24px;
  --year-day-height: 22px;
  --year-row-gap: 14px;
  --year-padding-block: 14px;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--year-row-gap) 20px;
  padding: var(--year-padding-block) 14px;
}
.year-month {
  min-width: 0;
}
.year-month-title {
  display: block;
  height: var(--year-heading-height);
  border-radius: 6px;
  padding-inline: 5px;
  font-size: 15px;
  font-weight: 700;
}
.current-month {
  color: var(--calendar-accent);
}
.year-grid {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
}
.year-weekday {
  color: var(--calendar-secondary);
  text-align: center;
  font-size: 11px;
  line-height: var(--year-day-height);
}
.year-cell {
  display: grid;
  place-items: center;
  min-height: var(--year-day-height);
}
.year-day {
  position: relative;
  display: grid;
  place-items: center;
  width: 100%;
  max-width: 27px;
  height: var(--year-day-height);
  border-radius: 6px;
  font-size: 12px;
  line-height: 1;
}
.year-day:hover,
.year-month-title:hover {
  background: var(--calendar-selection);
}
.weekend {
  color: var(--calendar-weekend);
}
.year-day.current-day {
  border-radius: 50%;
  width: var(--year-day-height);
  color: white;
  background: var(--calendar-today);
}
.marked:not(.current-day)::after {
  position: absolute;
  bottom: 2px;
  width: 3px;
  height: 3px;
  border-radius: 50%;
  background: var(--calendar-accent);
  content: '';
}
@container calendar-detail (min-width: 480px) {
  .calendar-year {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
@container calendar-detail (min-width: 720px) {
  .calendar-year {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}
@container calendar-detail (max-height: 600px) {
  .calendar-year {
    --year-day-height: 18px;
    --year-row-gap: 8px;
    --year-padding-block: 10px;
    column-gap: 16px;
    padding-inline: 12px;
  }
}
@container calendar-detail (min-width: 880px) {
  .calendar-year {
    grid-template-columns: repeat(4, minmax(0, 1fr));
    /* 三排月份，每排最多一行星期和六周。按工具栏下方的实际可用高度分配。 */
    --year-day-height: clamp(
      18px,
      calc(
        (
            100cqh - 2 * var(--year-padding-block) - 2 * var(--year-row-gap) - 3 *
              var(--year-heading-height)
          ) /
          21
      ),
      22px
    );
  }
}
</style>
