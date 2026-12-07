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
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 14px 20px;
  padding: 14px;
}
.year-month {
  min-width: 0;
  min-height: 162px;
}
.year-month-title {
  border-radius: 6px;
  padding: 2px 5px;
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
  line-height: 22px;
}
.year-cell {
  display: grid;
  place-items: center;
  min-height: 22px;
}
.year-day {
  position: relative;
  display: grid;
  place-items: center;
  width: 100%;
  max-width: 27px;
  height: 22px;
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
  width: 22px;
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
@container calendar-detail (min-width: 880px) {
  .calendar-year {
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }
}
@container calendar-detail (max-height: 600px) {
  .calendar-year {
    gap: 8px 16px;
    padding: 10px 12px;
  }
  .year-month {
    min-height: 120px;
  }
  .year-weekday {
    font-size: 10px;
    line-height: 15px;
  }
  .year-cell {
    min-height: 15px;
  }
  .year-day {
    max-width: 24px;
    height: 15px;
    font-size: 11px;
  }
  .year-day.current-day {
    width: 15px;
  }
}
</style>
