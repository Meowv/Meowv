<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue';
import { UiIcon } from '@/shared/icons';
import { intlLocale } from '@/i18n';
import ContextMenu from '@/shared/ui/ContextMenu.vue';
import type { MenuEntry } from '@/shared/ui/contextMenu';
import type { WidgetDetailEvents, WidgetDetailProps } from '../contract';
import { calendarEvents, lunarDate, type CalendarEvent } from './calendar';
import {
  addCalendarDays,
  calendarDateKey,
  calendarDayDistance,
  calendarMonth,
  calendarWeekdays,
  MAX_CALENDAR_YEAR,
  MIN_CALENDAR_YEAR,
  selectCalendarMonth,
} from './calendarDates';
import { useCalendarToday } from './useCalendarToday';
import { useCalendarHolidays } from './holidays/useCalendarHolidays';
import CalendarYearView from './CalendarYearView.vue';
import './calendar.css';

defineOptions({ inheritAttrs: false });
const props = defineProps<WidgetDetailProps>();
const emit = defineEmits<WidgetDetailEvents>();

type CalendarView = 'year' | 'month';
const today = useCalendarToday(() => props.timeZone);
const view = ref<CalendarView>('month');
const selected = ref(today.value);
const displayed = ref(monthOf(today.value));
const pickerOpen = ref(false);
const pickerYear = ref(displayed.value.getFullYear());
const pickerYearInput = ref<HTMLInputElement | null>(null);
const pickerTrigger = ref<HTMLButtonElement | null>(null);
const addedKey = ref<string | null>(null);
const dayMenu = ref<{
  date: Date;
  x: number;
  y: number;
  trigger: HTMLElement;
  portal: HTMLElement | 'body';
}>();

const locale = computed(() => intlLocale(props.language));
const chinese = computed(() => locale.value.startsWith('zh'));
const weekdays = computed(() => calendarWeekdays(locale.value));
const months = computed(() => {
  const format = new Intl.DateTimeFormat(locale.value, { month: 'long' });
  return Array.from({ length: 12 }, (_, month) => format.format(new Date(2024, month, 1)));
});
const dateFormat = computed(() => new Intl.DateTimeFormat(locale.value, { dateStyle: 'full' }));
const relativeFormat = computed(
  () => new Intl.RelativeTimeFormat(locale.value, { numeric: 'auto' }),
);
const todayKey = computed(() => calendarDateKey(today.value));
const selectedKey = computed(() => calendarDateKey(selected.value));
const displayedYear = computed(() => displayed.value.getFullYear());
const selectedYear = computed(() => selected.value.getFullYear());
const selectedDate = computed(() =>
  selected.value.toLocaleDateString(locale.value, { month: 'long', day: 'numeric' }),
);
const selectedWeekday = computed(() =>
  selected.value.toLocaleDateString(locale.value, { weekday: 'long' }),
);
const selectedLunar = computed(() => lunarDate(selected.value));
const selectedEvents = computed(() => calendarEvents(selected.value));
const canAdd = computed(() => props.host.canAddWidget());
const dayMenuEntries = computed<MenuEntry[]>(() => {
  const date = dayMenu.value?.date;
  if (!date) return [];
  const done = addedKey.value === calendarDateKey(date);
  if (!canAdd.value) {
    return [
      {
        id: 'add-countdown',
        label: props.t('widget.calendar.desktopFull'),
        appIcon: 'countdown',
        disabled: true,
      },
    ];
  }
  return [
    {
      id: 'add-countdown',
      label: props.t(done ? 'widget.calendar.countdownAdded' : 'widget.calendar.addCountdown'),
      appIcon: 'countdown',
      disabled: done,
    },
  ];
});
const { schedule, loading: holidayLoading } = useCalendarHolidays(
  () => displayedYear.value,
  () => !props.minimized,
);
const selectedHoliday = computed(() => schedule.value.days.get(selectedKey.value));
const holidayCoverage = computed(
  () => schedule.value.coverage[selectedYear.value] ?? 'unavailable',
);
const title = computed(() =>
  displayed.value.toLocaleDateString(
    locale.value,
    view.value === 'year' ? { year: 'numeric' } : { year: 'numeric', month: 'long' },
  ),
);

const days = computed(() =>
  calendarMonth(displayed.value).map((day) => {
    const event = calendarEvents(day.date)[0];
    return {
      ...day,
      holiday: schedule.value.days.get(day.key),
      inRange: inRange(day.date),
      text: event ? eventName(event) : lunarDate(day.date).shortText,
      tone: event?.kind,
    };
  }),
);

const upcoming = computed(() => {
  const result: { key: string; text: string; date: Date; relative: string }[] = [];
  for (let offset = 1; offset <= 62 && result.length < 5; offset++) {
    const date = addCalendarDays(today.value, offset);
    const events = calendarEvents(date);
    if (events.length === 0) continue;
    result.push({
      key: calendarDateKey(date),
      text: events.map(eventName).join(chinese.value ? '、' : ', '),
      date,
      relative: relativeFormat.value.format(calendarDayDistance(today.value, date), 'day'),
    });
  }
  return result;
});

watch(today, (next, previous) => {
  if (selectedKey.value !== calendarDateKey(previous)) return;
  if (displayed.value.getTime() === monthOf(previous).getTime()) displayed.value = monthOf(next);
  selected.value = next;
  addedKey.value = null;
});

watch(view, () => {
  dayMenu.value = undefined;
});

watch(
  () => props.minimized,
  (minimized) => {
    if (minimized) dayMenu.value = undefined;
  },
);

function monthOf(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), 1);
}

function inRange(date: Date): boolean {
  return date.getFullYear() >= MIN_CALENDAR_YEAR && date.getFullYear() <= MAX_CALENDAR_YEAR;
}

function eventName(event: CalendarEvent): string {
  return event.name[chinese.value ? 0 : 1];
}

function dateLabel(date: Date): string {
  return dateFormat.value.format(date);
}

function adjacentPage(amount: number): Date {
  return new Date(
    displayedYear.value + (view.value === 'year' ? amount : 0),
    displayed.value.getMonth() + (view.value === 'month' ? amount : 0),
    1,
  );
}

function move(amount: number): void {
  const next = adjacentPage(amount);
  if (inRange(next)) displayed.value = next;
  pickerOpen.value = false;
}

function select(date: Date): void {
  if (!inRange(date)) return;
  if (selectedKey.value !== calendarDateKey(date)) addedKey.value = null;
  selected.value = date;
  displayed.value = monthOf(date);
  pickerOpen.value = false;
  dayMenu.value = undefined;
}

function openYearMonth(month: number): void {
  openYearDay(selectCalendarMonth(selected.value, displayedYear.value, month));
}

function openYearDay(date: Date): void {
  select(date);
  view.value = 'month';
  void nextTick(() => pickerTrigger.value?.focus());
}

function setView(next: CalendarView): void {
  view.value = next;
  pickerOpen.value = false;
}

function togglePicker(): void {
  if (pickerOpen.value) {
    closePicker();
    return;
  }
  pickerYear.value = displayedYear.value;
  pickerOpen.value = true;
  void nextTick(() => pickerYearInput.value?.focus());
}

function closePicker(): void {
  pickerOpen.value = false;
  void nextTick(() => pickerTrigger.value?.focus());
}

function jump(month: number, nextView: CalendarView = view.value): void {
  if (
    !Number.isInteger(pickerYear.value) ||
    pickerYear.value < MIN_CALENDAR_YEAR ||
    pickerYear.value > MAX_CALENDAR_YEAR
  ) {
    pickerYearInput.value?.reportValidity();
    return;
  }
  select(selectCalendarMonth(selected.value, pickerYear.value, month));
  view.value = nextView;
  closePicker();
}

function openDayMenu(date: Date, event: MouseEvent): void {
  const trigger = event.currentTarget as HTMLElement;
  dayMenu.value = {
    date,
    x: event.clientX,
    y: event.clientY,
    trigger,
    portal: trigger.closest<HTMLElement>('[data-window-host]') ?? 'body',
  };
}

function addCountdown(date: Date): void {
  const key = calendarDateKey(date);
  if (!canAdd.value || addedKey.value === key) return;
  const event = calendarEvents(date)[0];
  emit('add-widget', 'countdown', 'medium', {
    widgetType: 'countdown',
    eventName: event
      ? eventName(event)
      : date.toLocaleDateString(locale.value, { month: 'long', day: 'numeric' }),
    targetDate: key,
  });
  addedKey.value = key;
}

function handleDayMenu(id: string): void {
  const date = dayMenu.value?.date;
  dayMenu.value = undefined;
  if (id === 'add-countdown' && date) addCountdown(date);
}
</script>

<template>
  <div class="calendar-detail calendar-colors" data-calendar-detail>
    <header class="calendar-toolbar">
      <div class="calendar-title">
        <button
          ref="pickerTrigger"
          type="button"
          class="calendar-title-button"
          :aria-expanded="pickerOpen"
          :title="t('widget.calendar.chooseMonth')"
          @click="togglePicker"
        >
          {{ title }} <UiIcon name="chevron-down" :size="14" />
        </button>
        <div
          v-if="pickerOpen"
          class="calendar-picker context-menu-glass"
          @keydown.esc.stop.prevent="closePicker"
        >
          <label class="calendar-picker-year">
            {{ t('widget.calendar.year') }}
            <input
              ref="pickerYearInput"
              v-model.number="pickerYear"
              type="number"
              :min="MIN_CALENDAR_YEAR"
              :max="MAX_CALENDAR_YEAR"
              required
              @keydown.enter.prevent="jump(displayed.getMonth())"
            />
          </label>
          <div class="calendar-picker-months">
            <button
              v-for="(month, index) in months"
              :key="index"
              type="button"
              :aria-pressed="index === displayed.getMonth() && pickerYear === displayedYear"
              @click="jump(index, 'month')"
            >
              {{ month }}
            </button>
          </div>
        </div>
      </div>

      <div class="calendar-segments" role="group" :aria-label="t('widget.calendar.view')">
        <button type="button" :aria-pressed="view === 'year'" @click="setView('year')">
          {{ t('widget.calendar.yearView') }}
        </button>
        <button type="button" :aria-pressed="view === 'month'" @click="setView('month')">
          {{ t('widget.calendar.monthView') }}
        </button>
      </div>

      <div class="calendar-nav">
        <button type="button" class="calendar-control" @click="select(today)">
          {{ t('widget.calendar.today') }}
        </button>
        <button
          type="button"
          class="calendar-control calendar-arrow"
          :aria-label="
            t(view === 'year' ? 'widget.calendar.previousYear' : 'widget.calendar.previousMonth')
          "
          :disabled="!inRange(adjacentPage(-1))"
          @click="move(-1)"
        >
          <UiIcon name="chevron-left" :size="17" />
        </button>
        <button
          type="button"
          class="calendar-control calendar-arrow"
          :aria-label="
            t(view === 'year' ? 'widget.calendar.nextYear' : 'widget.calendar.nextMonth')
          "
          :disabled="!inRange(adjacentPage(1))"
          @click="move(1)"
        >
          <UiIcon name="chevron-right" :size="17" />
        </button>
      </div>
    </header>

    <div
      :key="view"
      class="calendar-scroll studio-scrollbar"
      :class="{ 'calendar-scroll--year': view === 'year' }"
    >
      <CalendarYearView
        v-if="view === 'year'"
        :year="displayedYear"
        :today="today"
        :today-key="todayKey"
        :weekdays="weekdays"
        :months="months"
        :date-label="dateLabel"
        :holidays="schedule.days"
        @month="openYearMonth"
        @day="openYearDay"
      />

      <div v-else class="calendar-month-body" data-calendar-month>
        <div class="calendar-month-grid">
          <div
            v-for="(weekday, index) in weekdays"
            :key="index"
            class="month-weekday"
            :class="{ weekend: index >= 5 }"
          >
            {{ weekday }}
          </div>
          <div v-for="day in days" :key="day.key" class="month-cell">
            <button
              type="button"
              class="month-day"
              :class="{ weekend: day.weekend, 'outside-month': !day.inMonth }"
              :disabled="!day.inRange"
              :aria-current="day.key === todayKey ? 'date' : undefined"
              :aria-pressed="day.key === selectedKey"
              :aria-label="
                [
                  dateLabel(day.date),
                  day.text,
                  day.holiday && t('widget.calendar.holiday.' + day.holiday.type),
                ]
                  .filter(Boolean)
                  .join('，')
              "
              @click="select(day.date)"
              @contextmenu.prevent.stop="openDayMenu(day.date, $event)"
            >
              <span class="month-day-top">
                <span class="month-number">{{ day.number }}</span>
                <span
                  v-if="day.holiday"
                  class="month-status"
                  :class="day.holiday.type"
                  :title="day.holiday.title"
                >
                  {{ t('widget.calendar.' + day.holiday.type) }}
                </span>
              </span>
              <span class="month-day-copy" :class="day.tone">{{ day.text }}</span>
            </button>
          </div>
        </div>

        <aside class="calendar-sidebar">
          <div class="calendar-selected">
            <div class="selected-year">{{ selectedYear }}</div>
            <h2>{{ selectedDate }}</h2>
            <p>{{ selectedWeekday }}</p>
            <p>{{ t('widget.calendar.lunar', { date: selectedLunar.fullText }) }}</p>
            <p>
              {{
                t('widget.calendar.lunarYear', {
                  year: selectedLunar.year,
                  zodiac: selectedLunar.zodiac,
                })
              }}
            </p>
          </div>

          <section class="calendar-sidebar-section">
            <h3>{{ t('widget.calendar.events') }}</h3>
            <ul v-if="selectedEvents.length">
              <li v-for="event in selectedEvents" :key="event.name[0]" :class="event.kind">
                {{ eventName(event) }}
              </li>
            </ul>
            <p v-else>{{ t('widget.calendar.noEvents') }}</p>
            <p v-if="selectedHoliday" class="holiday-summary">
              <strong :class="selectedHoliday.type">{{
                t('widget.calendar.holiday.' + selectedHoliday.type)
              }}</strong>
              {{ selectedHoliday.period?.title ?? selectedHoliday.title }}
            </p>
            <p
              v-else-if="!holidayLoading && holidayCoverage !== 'complete'"
              class="holiday-summary"
            >
              {{ t('widget.calendar.holiday.' + holidayCoverage) }}
            </p>
          </section>

          <section class="calendar-sidebar-section">
            <h3>{{ t('widget.calendar.upcoming') }}</h3>
            <ul>
              <li v-for="event in upcoming" :key="event.key">
                <button
                  type="button"
                  class="calendar-upcoming"
                  :title="dateLabel(event.date)"
                  @click="select(event.date)"
                >
                  <span>{{ event.text }}</span><small>{{ event.relative }}</small>
                </button>
              </li>
            </ul>
          </section>
        </aside>
      </div>
    </div>

    <Teleport v-if="dayMenu" :to="dayMenu.portal">
      <ContextMenu
        data-ignore-space-lock
        :x="dayMenu.x"
        :y="dayMenu.y"
        :entries="dayMenuEntries"
        :return-target="dayMenu.trigger"
        @close="dayMenu = undefined"
        @select="handleDayMenu"
      />
    </Teleport>
  </div>
</template>

<style scoped>
.calendar-detail {
  container: calendar-detail / size;
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
}
.calendar-toolbar {
  position: relative;
  z-index: 1;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 12px;
  padding: 12px 16px;
  border-bottom: 1px solid var(--calendar-divider);
}
.calendar-title {
  position: relative;
}
.calendar-title-button {
  display: flex;
  align-items: center;
  gap: 6px;
  min-height: 34px;
  border-radius: 8px;
  font-size: 19px;
  font-weight: 700;
  text-align: left;
}
.calendar-title-button svg {
  color: var(--calendar-secondary);
  flex-shrink: 0;
}
.calendar-segments,
.calendar-nav {
  display: flex;
  align-items: center;
  gap: 3px;
}
.calendar-segments {
  padding: 3px;
  border-radius: 9px;
  background: var(--studio-control);
}
.calendar-segments button,
.calendar-control {
  min-height: 28px;
  padding: 2px 10px;
  border-radius: 7px;
  font-size: 13px;
  font-weight: 590;
  white-space: nowrap;
}
.calendar-segments button {
  padding-inline: 14px;
}
.calendar-segments button[aria-pressed='true'] {
  background: var(--studio-raised);
}
.calendar-control {
  background: var(--studio-control);
}
.calendar-control:hover:not(:disabled),
.calendar-picker-months button:hover,
.calendar-picker-months button[aria-pressed='true'] {
  background: var(--studio-hover);
}
.calendar-control:disabled {
  opacity: 0.55;
}
.calendar-arrow {
  display: grid;
  width: 32px;
  place-items: center;
  padding-inline: 0;
}
.calendar-picker {
  position: absolute;
  top: calc(100% + 6px);
  left: 0;
  width: min(252px, calc(100cqw - 32px));
  padding: 12px;
  border-radius: 14px;
}
.calendar-picker-year {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: 13px;
}
.calendar-picker-year input {
  width: 85px;
  padding: 5px 8px;
  border-radius: 6px;
  background: var(--studio-control);
}
.calendar-picker-months {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  margin-top: 8px;
  gap: 4px;
}
.calendar-picker-months button {
  padding: 6px 3px;
  border-radius: 6px;
  font-size: 13px;
}
.calendar-scroll {
  flex: 1;
  min-height: 0;
  overflow: auto;
}
.calendar-scroll--year {
  container-type: size;
}
@container calendar-detail (min-width: 880px) and (min-height: 520px) {
  .calendar-scroll:not(.calendar-scroll--year) {
    overflow: hidden;
  }
}
.calendar-month-body {
  display: grid;
  min-height: 100%;
  grid-template-columns: minmax(0, 1fr);
}
.calendar-month-grid {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  grid-template-rows: 26px;
  grid-auto-rows: minmax(54px, 1fr);
  padding: 12px 10px 14px;
}
.month-weekday {
  padding-inline: 5px;
  font-size: 12px;
  font-weight: 650;
  line-height: 26px;
}
.month-cell {
  display: flex;
  min-width: 0;
  border-top: 1px solid var(--calendar-divider);
}
.month-day {
  display: flex;
  width: 100%;
  min-width: 0;
  flex-direction: column;
  align-items: stretch;
  gap: 2px;
  padding: 3px 2px;
  border-radius: 8px;
  text-align: left;
}
.month-day:hover,
.month-day[aria-pressed='true'] {
  background: var(--calendar-selection);
}
.month-day:focus-visible {
  z-index: 1;
}
.month-day.outside-month {
  color: var(--calendar-secondary);
  opacity: 0.63;
}
.weekend {
  color: var(--calendar-weekend);
}
.month-day-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
}
.month-number {
  display: grid;
  width: 28px;
  height: 28px;
  place-items: center;
  border-radius: 50%;
  font-size: 17px;
  font-weight: 630;
  font-variant-numeric: tabular-nums;
}
.month-day[aria-current='date'] .month-number {
  background: var(--calendar-today);
  color: white;
}
.month-status {
  padding-inline: 1px;
  font-size: 10px;
  font-weight: 700;
}
.month-day-copy {
  padding-inline: 3px;
  overflow: hidden;
  color: var(--calendar-secondary);
  font-size: 11px;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.chinese,
.dayoff {
  color: var(--calendar-accent);
}
.solarTerm {
  color: var(--calendar-term);
}
.workday {
  color: var(--calendar-workday);
}
.calendar-sidebar {
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding: 18px 16px;
  border-top: 1px solid var(--calendar-divider);
}
.calendar-sidebar h2 {
  font-size: 28px;
  line-height: 1.15;
  font-weight: 700;
  margin-block: 2px 7px;
}
.calendar-sidebar h3 {
  margin-bottom: 4px;
  font-size: 13px;
  font-weight: 680;
}
.calendar-sidebar p,
.selected-year {
  color: var(--calendar-secondary);
  font-size: 12px;
  line-height: 1.65;
}
.calendar-sidebar li {
  font-size: 12px;
}
.calendar-sidebar-section {
  padding-top: 12px;
  border-top: 1px solid var(--calendar-divider);
}
.holiday-summary {
  margin-top: 6px;
}
.holiday-summary strong {
  margin-inline-end: 3px;
}
.calendar-upcoming {
  display: flex;
  align-items: start;
  justify-content: space-between;
  width: 100%;
  gap: 8px;
  padding: 3px 0;
  text-align: left;
}
.calendar-upcoming:hover {
  color: var(--calendar-accent);
}
.calendar-upcoming small {
  color: var(--calendar-secondary);
  flex: none;
  font-size: 11px;
}
@container calendar-detail (min-width: 480px) {
  .calendar-toolbar {
    display: grid;
    grid-template-columns: 1fr auto 1fr;
  }
  .calendar-nav {
    justify-content: flex-end;
  }
  .calendar-month-grid {
    padding-inline: 16px;
  }
  .month-day {
    padding-inline: 5px;
  }
  .month-weekday {
    padding-inline: 10px;
  }
}
@container calendar-detail (min-width: 880px) {
  .calendar-month-body {
    grid-template-columns: minmax(0, 1fr) 260px;
  }
  .calendar-sidebar {
    border-top: 0;
    border-inline-start: 1px solid var(--calendar-divider);
  }
  .calendar-month-grid {
    grid-auto-rows: minmax(65px, 1fr);
  }
  .month-number {
    font-size: 19px;
  }
}
/* 常见笔记本上详情窗口会被压到约 580px 高，收紧留白让整页一次放下。 */
@container calendar-detail (max-height: 600px) {
  .calendar-toolbar {
    padding-block: 8px;
  }
  .calendar-title-button {
    min-height: 30px;
    font-size: 17px;
  }
  .calendar-month-grid {
    grid-template-rows: 22px;
    grid-auto-rows: minmax(44px, 1fr);
    padding-block: 8px 10px;
  }
  .month-weekday {
    line-height: 22px;
  }
  .month-number {
    width: 24px;
    height: 24px;
    font-size: 15px;
  }
  .month-day-copy {
    font-size: 10px;
  }
  .calendar-sidebar {
    gap: 10px;
    padding: 12px;
  }
  .calendar-sidebar h2 {
    font-size: 24px;
    margin-block: 1px 4px;
  }
  .calendar-sidebar p,
  .selected-year {
    font-size: 11px;
    line-height: 1.5;
  }
  .calendar-sidebar-section {
    padding-top: 8px;
  }
  .calendar-upcoming {
    padding-block: 1px;
  }
}
</style>
