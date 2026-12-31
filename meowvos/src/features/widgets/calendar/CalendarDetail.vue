<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue';
import { useWindowCommands, type WindowCommand } from '@/shared/windows/commands';
import { UiIcon } from '@/shared/icons';
import { intlLocale } from '@/i18n';
import { showToast } from '@/shared/composables/useToast';
import ContextMenu from '@/shared/ui/ContextMenu.vue';
import {
  windowContextMenuPosition,
  type MenuEntry,
  type WindowContextMenuPosition,
} from '@/shared/ui/contextMenu';
import type { WidgetConfig } from '@/domain/widget';
import type { WidgetDetailEvents, WidgetDetailProps } from '../contract';
import { limitCountdownName } from '../countdown/countdownConfig';
import { dateTimeInputIso } from '../runtime/dateTime';
import { localizedHoliday } from '@/i18n/widgets/calendarEvents';
import { calendarEvents, lunarLabel, lunarDate, type CalendarEvent } from './calendar';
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
defineEmits<WidgetDetailEvents>();

type CalendarView = 'year' | 'month';
const today = useCalendarToday(() => props.timeZone);
const view = ref<CalendarView>('month');
const selected = ref(today.value);
// Browsing with the keyboard must not change the sidebar until a date is activated.
const cursor = ref(today.value);
const displayed = computed(() => monthOf(cursor.value));
const pickerOpen = ref(false);
const pickerYear = ref(displayed.value.getFullYear());
const pickerAnchor = ref<HTMLElement | null>(null);
const pickerYearInput = ref<HTMLInputElement | null>(null);
const pickerTrigger = ref<HTMLButtonElement | null>(null);
const calendarViewport = ref<HTMLElement | null>(null);
const monthGrid = ref<HTMLElement | null>(null);
const sidebar = ref<HTMLElement | null>(null);
const dayMenu = ref<{ date: Date } & WindowContextMenuPosition>();

const locale = computed(() => intlLocale(props.language));
const chinese = computed(() => locale.value.startsWith('zh'));
const weekdays = computed(() => calendarWeekdays(locale.value));
const months = computed(() => {
  const format = new Intl.DateTimeFormat(locale.value, { month: 'long' });
  return Array.from({ length: 12 }, (_, month) => format.format(new Date(2024, month, 1)));
});
const dateFormat = computed(() => new Intl.DateTimeFormat(locale.value, { dateStyle: 'full' }));
const upcomingFormat = computed(
  () => new Intl.DateTimeFormat(locale.value, { month: '2-digit', day: '2-digit' }),
);
const relativeFormat = computed(
  () => new Intl.RelativeTimeFormat(locale.value, { numeric: 'auto' }),
);
const todayKey = computed(() => calendarDateKey(today.value));
const cursorKey = computed(() => calendarDateKey(cursor.value));
const selectedKey = computed(() => calendarDateKey(selected.value));
const displayedYear = computed(() => displayed.value.getFullYear());
const selectedYear = computed(() => selected.value.getFullYear());
const selectedYearLabel = computed(() =>
  selected.value.toLocaleDateString(locale.value, { year: 'numeric' }),
);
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
  if (!canAdd.value) {
    return [
      {
        id: 'add-countdown',
        label: props.t('widget.calendar.desktopFull'),
        icon: 'clock',
        disabled: true,
      },
    ];
  }
  const target = countdownTarget(date);
  const done = !!target && (props.host.hasCountdown?.(target) ?? false);
  return [
    {
      id: 'add-countdown',
      label: props.t(done ? 'widget.calendar.countdownAddedOn' : 'widget.calendar.addCountdownOn', {
        date: menuDateLabel(date),
      }),
      icon: 'clock',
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
      text: event ? eventName(event) : chinese.value ? lunarDate(day.date).shortText : '',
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
  if (cursorKey.value === selectedKey.value) {
    const focused = calendarViewport.value?.querySelector('[data-calendar-day]:focus');
    cursor.value = next;
    if (focused) focusDate();
  }
  selected.value = next;
});

watch(view, () => {
  dayMenu.value = undefined;
});

watch(pickerOpen, (open, _, onCleanup) => {
  if (!open) return;
  const dismiss = (event: PointerEvent) => {
    if (pickerAnchor.value && !event.composedPath().includes(pickerAnchor.value)) {
      pickerOpen.value = false;
    }
  };
  document.addEventListener('pointerdown', dismiss, true);
  onCleanup(() => document.removeEventListener('pointerdown', dismiss, true));
});

watch(
  [displayed, view],
  ([next, mode], [previous, previousMode]) => {
    if (mode !== previousMode || next.getTime() === previous.getTime()) return;
    if (mode === 'year' && next.getFullYear() === previous.getFullYear()) return;
    fadeIn(mode === 'year' ? calendarViewport.value?.firstElementChild : monthGrid.value);
  },
  { flush: 'post' },
);
watch(selectedKey, () => fadeIn(sidebar.value), { flush: 'post' });

watch(
  () => props.minimized,
  (minimized) => {
    if (!minimized) return;
    dayMenu.value = undefined;
    pickerOpen.value = false;
  },
);

function fadeIn(element?: Element | null): void {
  if (!element?.animate || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  element.animate([{ opacity: 0.72 }, { opacity: 1 }], { duration: 120, easing: 'ease-out' });
}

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
  if (inRange(next)) {
    cursor.value = selectCalendarMonth(selected.value, next.getFullYear(), next.getMonth());
  }
  pickerOpen.value = false;
}

function focusDate(): void {
  void nextTick(() => {
    calendarViewport.value
      ?.querySelector<HTMLButtonElement>(`[data-calendar-day="${cursorKey.value}"]`)
      ?.focus({ preventScroll: true });
  });
}

function navigateDate(date: Date, event: KeyboardEvent): void {
  if (
    event.defaultPrevented ||
    event.isComposing ||
    event.ctrlKey ||
    event.metaKey ||
    event.altKey ||
    event.shiftKey
  )
    return;
  const weekday = (date.getDay() + 6) % 7;
  const offsets: Record<string, number> = {
    ArrowLeft: -1,
    ArrowRight: 1,
    ArrowUp: -7,
    ArrowDown: 7,
    Home: -weekday,
    End: 6 - weekday,
  };
  if (!Object.hasOwn(offsets, event.key)) return;
  event.preventDefault();
  event.stopPropagation();
  const next = addCalendarDays(date, offsets[event.key]);
  if (!inRange(next)) return;
  cursor.value = next;
  focusDate();
}

function select(date: Date): void {
  if (!inRange(date)) return;
  cursor.value = date;
  selected.value = date;
  pickerOpen.value = false;
  dayMenu.value = undefined;
}

function openYearMonth(month: number): void {
  openYearDay(selectCalendarMonth(selected.value, displayedYear.value, month));
}

function openYearDay(date: Date): void {
  select(date);
  view.value = 'month';
  focusDate();
}

function setView(next: CalendarView): void {
  view.value = next;
  pickerOpen.value = false;
  focusDate();
}

useWindowCommands(
  (): WindowCommand[] => [
    ...(['year', 'month'] as const).map((mode): WindowCommand => ({
      id: 'view.calendar.' + mode,
      section: 'view' as const,
      label: props.t(mode === 'year' ? 'widget.calendar.yearView' : 'widget.calendar.monthView'),
      icon: mode === 'year' ? 'calendar' : 'calendar-month',
      checked: view.value === mode,
      radio: true,
      invoke: () => setView(mode),
    })),
    {
      id: 'view.calendar.jump',
      section: 'view',
      label: props.t('widget.calendar.chooseMonth'),
      icon: 'current-location' as const,
      invoke: openPicker,
    },
    {
      id: 'view.calendar.today',
      section: 'view',
      label: props.t('widget.calendar.today'),
      icon: 'clock' as const,
      invoke: () => {
        select(today.value);
        focusDate();
      },
    },
  ],
  () => selectedKey.value,
);

function togglePicker(): void {
  if (pickerOpen.value) {
    closePicker();
    return;
  }
  openPicker();
}

function openPicker(): void {
  pickerYear.value = displayedYear.value;
  pickerOpen.value = true;
  void nextTick(() => pickerYearInput.value?.focus());
}

function closePicker(): void {
  pickerOpen.value = false;
  void nextTick(() => pickerTrigger.value?.focus());
}

function onPickerEscape(event: KeyboardEvent): void {
  if (!pickerOpen.value) return;
  event.stopPropagation();
  event.preventDefault();
  closePicker();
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
  focusDate();
}

function menuDateLabel(date: Date): string {
  const options: Intl.DateTimeFormatOptions = { month: 'long', day: 'numeric' };
  if (date.getFullYear() !== today.value.getFullYear()) options.year = 'numeric';
  return date.toLocaleDateString(locale.value, options);
}

/** 默认目标为所选日期最后一分钟，避免当天添加后立刻显示“已过去”。 */
function countdownTarget(date: Date): string {
  return dateTimeInputIso(`${calendarDateKey(date)}T23:59`, props.timeZone) ?? '';
}

function countdownConfigFor(date: Date): WidgetConfig<'countdown'> | undefined {
  const targetDate = countdownTarget(date);
  if (!targetDate) return;
  const event = calendarEvents(date)[0];
  const name = event
    ? eventName(event)
    : date.toLocaleDateString(locale.value, { year: 'numeric', month: 'long', day: 'numeric' });
  return {
    widgetType: 'countdown',
    eventName: limitCountdownName(name),
    targetDate,
  };
}

function eventTrigger(event: Event): HTMLElement | undefined {
  for (const node of [event.currentTarget, event.target]) {
    if (!(node instanceof HTMLElement)) continue;
    return node.closest<HTMLElement>('[data-calendar-day]') ?? node;
  }
  return;
}

function openDayMenu(
  date: Date,
  event: Pick<MouseEvent, 'currentTarget' | 'clientX' | 'clientY'>,
): void {
  if (!inRange(date)) return;
  select(date);
  const position = windowContextMenuPosition(event);
  if (!position) return;
  dayMenu.value = { date, ...position };
}

function onDayKeydown(date: Date, event: KeyboardEvent): void {
  if (
    !event.defaultPrevented &&
    !event.isComposing &&
    !event.ctrlKey &&
    !event.metaKey &&
    !event.altKey &&
    (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10'))
  ) {
    const trigger = eventTrigger(event);
    if (!trigger) return;
    event.preventDefault();
    event.stopPropagation();
    openDayMenu(date, { currentTarget: trigger, clientX: 0, clientY: 0 });
    return;
  }
  navigateDate(date, event);
}

function addCountdown(date: Date): void {
  const config = countdownConfigFor(date);
  if (!config || !canAdd.value) return;
  const added = props.host.addWidget('countdown', 'medium', config);
  if (added === false) {
    showToast(props.t('widget.calendar.desktopFull'), {
      kind: 'warning',
      key: 'calendar-countdown',
    });
    return;
  }
  showToast(props.t('widget.calendar.countdownAdded'), {
    kind: 'success',
    key: 'calendar-countdown',
  });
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
      <div ref="pickerAnchor" class="calendar-title" @keydown.esc="onPickerEscape">
        <button
          ref="pickerTrigger"
          type="button"
          class="calendar-title-button"
          :aria-expanded="pickerOpen"
          :title="t('widget.calendar.chooseMonth')"
          @click="togglePicker"
        >
          {{ title }} <UiIcon name="chevron-down" :size="12" />
        </button>
        <div v-if="pickerOpen" class="calendar-picker context-menu-glass">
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

      <div class="calendar-nav">
        <button type="button" class="calendar-control" @click="select(today)">
          {{ t('widget.calendar.today') }}
        </button>
        <div class="calendar-arrows">
          <button
            type="button"
            class="calendar-control"
            :aria-label="
              t(view === 'year' ? 'widget.calendar.previousYear' : 'widget.calendar.previousMonth')
            "
            :disabled="!inRange(adjacentPage(-1))"
            @click="move(-1)"
          >
            <UiIcon name="chevron-left" :size="16" />
          </button>
          <button
            type="button"
            class="calendar-control"
            :aria-label="
              t(view === 'year' ? 'widget.calendar.nextYear' : 'widget.calendar.nextMonth')
            "
            :disabled="!inRange(adjacentPage(1))"
            @click="move(1)"
          >
            <UiIcon name="chevron-right" :size="16" />
          </button>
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
    </header>

    <div :key="view" ref="calendarViewport" class="calendar-viewport">
      <CalendarYearView
        v-if="view === 'year'"
        :year="displayedYear"
        :today="today"
        :today-key="todayKey"
        :selected-key="selectedKey"
        :cursor-key="cursorKey"
        :weekdays="weekdays"
        :months="months"
        :date-label="dateLabel"
        :holidays="schedule.days"
        @month="openYearMonth"
        @day="openYearDay"
        @navigate="onDayKeydown"
        @menu="openDayMenu"
      />

      <div v-else class="calendar-month-body" data-calendar-month>
        <div ref="monthGrid" class="calendar-month-pane">
          <div class="calendar-month-grid" :style="{ '--month-weeks': days.length / 7 }">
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
                :data-calendar-day="day.key"
                :tabindex="day.key === cursorKey ? 0 : -1"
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
                @keydown="onDayKeydown(day.date, $event)"
                @click="select(day.date)"
                @contextmenu.prevent.stop="openDayMenu(day.date, $event)"
              >
                <span class="month-day-top">
                  <span class="month-number calendar-day-number">{{ day.number }}</span>
                </span>
                <span
                  v-if="day.holiday"
                  class="month-status"
                  :class="day.holiday.type"
                  :title="localizedHoliday(day.holiday.period?.title ?? day.holiday.title, chinese)"
                >
                  {{ t('widget.calendar.' + day.holiday.type) }}
                </span>
                <span class="month-day-copy" :class="day.tone">{{ day.text }}</span>
              </button>
            </div>
          </div>
        </div>

        <aside class="calendar-sidebar">
          <div ref="sidebar" class="calendar-sidebar-content">
            <div class="calendar-selected">
              <div class="selected-year">{{ selectedYearLabel }}</div>
              <h2>{{ selectedDate }}</h2>
              <p class="selected-weekday" :class="{ 'selected-today': selectedKey === todayKey }">
                {{ selectedWeekday }}
              </p>
              <div v-if="chinese" class="selected-lunar">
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
              <div v-else class="selected-lunar">{{ lunarLabel(selected, false) }}</div>
            </div>

            <section class="calendar-sidebar-section calendar-events">
              <h3>{{ t('widget.calendar.events') }}</h3>
              <ul v-if="selectedEvents.length">
                <li
                  v-for="event in selectedEvents"
                  :key="event.name[0]"
                  class="calendar-event"
                  :class="event.kind"
                >
                  {{ eventName(event) }}
                </li>
              </ul>
              <p v-else>{{ t('widget.calendar.noEvents') }}</p>
              <p v-if="selectedHoliday" class="holiday-summary">
                <strong :class="selectedHoliday.type">{{
                  t('widget.calendar.holiday.' + selectedHoliday.type)
                }}</strong>
                {{
                  localizedHoliday(selectedHoliday.period?.title ?? selectedHoliday.title, chinese)
                }}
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
                    :title="`${dateLabel(event.date)} · ${event.text}`"
                    @click="select(event.date)"
                  >
                    <time :datetime="event.key">{{ upcomingFormat.format(event.date) }}</time>
                    <span>{{ event.text }}</span>
                    <small>{{ event.relative }}</small>
                  </button>
                </li>
              </ul>
            </section>
          </div>
        </aside>
      </div>
    </div>

    <Teleport v-if="dayMenu" :to="dayMenu.portal">
      <ContextMenu
        class="calendar-day-menu"
        data-ignore-space-lock
        density="compact"
        :min-width="156"
        :x="dayMenu.x"
        :y="dayMenu.y"
        :layer="dayMenu.layer"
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
  gap: 6px 12px;
  padding: 2px 16px 7px;
}
.calendar-title {
  position: relative;
  justify-self: start;
}
.calendar-title-button {
  display: flex;
  align-items: center;
  gap: 6px;
  min-height: 32px;
  padding-inline: 6px;
  margin-inline-start: -6px;
  border-radius: 7px;
  color: var(--calendar-text);
  font-size: 18px;
  font-weight: 600;
  text-align: start;
  transition: background-color 140ms ease;
}
.calendar-title-button svg {
  color: var(--calendar-secondary);
  flex-shrink: 0;
}
.calendar-nav,
.calendar-arrows,
.calendar-segments {
  display: flex;
  align-items: center;
}
.calendar-nav {
  gap: 6px;
}
.calendar-segments {
  gap: 2px;
  margin-inline-start: auto;
  padding: 2px;
  border-radius: 8px;
  background: var(--calendar-app-control);
}
.calendar-segments button,
.calendar-control {
  min-height: 28px;
  padding: 2px 10px;
  border-radius: 6px;
  color: var(--calendar-text);
  font-size: var(--text-control-size);
  font-weight: 500;
  white-space: nowrap;
  transition:
    background-color 140ms ease,
    color 140ms ease;
}
.calendar-segments button {
  min-width: 50px;
}
.calendar-segments button[aria-pressed='true'] {
  color: var(--calendar-accent);
  background: var(--calendar-app-selected);
  font-weight: 600;
}
.calendar-title-button:hover,
.calendar-segments button:hover:not([aria-pressed='true']),
.calendar-control:hover:not(:disabled),
.calendar-picker-months button:hover:not([aria-pressed='true']) {
  background: var(--calendar-app-hover);
}
.calendar-title-button:focus-visible,
.calendar-segments button:focus-visible,
.calendar-control:focus-visible,
.calendar-picker-months button:focus-visible,
.calendar-upcoming:focus-visible {
  background: var(--calendar-app-hover);
}
.calendar-title-button:active,
.calendar-segments button:active:not([aria-pressed='true']),
.calendar-control:active:not(:disabled),
.calendar-picker-months button:active:not([aria-pressed='true']),
.calendar-upcoming:active {
  background: var(--calendar-app-selected);
}
.calendar-control:disabled {
  opacity: 0.45;
}
.calendar-arrows {
  gap: 2px;
  padding: 2px;
  border-radius: 8px;
  background: var(--calendar-app-control);
}
.calendar-arrows .calendar-control {
  display: grid;
  width: 28px;
  min-height: 24px;
  place-items: center;
  padding-inline: 0;
}
.calendar-nav > .calendar-control:first-child {
  color: var(--calendar-accent);
  background: color-mix(in srgb, var(--calendar-accent) 10%, transparent);
  font-weight: 600;
}
.calendar-nav > .calendar-control:first-child:hover:not(:disabled) {
  background: color-mix(in srgb, var(--calendar-accent) 16%, transparent);
}
.calendar-picker {
  position: absolute;
  top: calc(100% + 6px);
  left: 0;
  width: min(240px, calc(100cqw - 32px));
  padding: 10px;
  border-radius: 12px;
  color: var(--calendar-text);
  transform-origin: top left;
  animation: calendar-picker-in 150ms ease-out;
}
.calendar-picker-year {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: var(--text-control-size);
}
.calendar-picker-year input {
  width: 84px;
  padding: 5px 8px;
  border-radius: 6px;
  background: var(--calendar-app-control);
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
  font-size: var(--text-control-size);
  transition: background-color 140ms ease;
}
.calendar-picker-months button[aria-pressed='true'] {
  background: var(--calendar-app-selected);
  color: var(--calendar-accent);
}
.calendar-viewport {
  container: calendar-viewport / size;
  display: grid;
  flex: 1;
  min-height: 0;
}
.calendar-viewport > * {
  animation: calendar-view-in 150ms ease-out;
}
.calendar-month-body {
  display: grid;
  min-height: 0;
  grid-template-columns: minmax(0, 1fr);
  grid-template-rows: minmax(0, 1fr) auto;
  gap: clamp(5px, 2cqh, 16px);
  padding: 0 clamp(8px, 1.7cqw, 20px) clamp(6px, 1.9cqh, 16px);
}
.calendar-month-pane {
  container: calendar-month-pane / size;
  min-width: 0;
  min-height: 0;
}
.calendar-month-grid {
  --month-weekday-height: clamp(16px, 5cqh, 27px);
  --month-row-height: calc((100cqh - var(--month-weekday-height)) / var(--month-weeks));
  --calendar-day-marker: clamp(
    12px,
    calc(var(--month-row-height) * 0.48),
    min(30px, calc(100cqw / 7 - 23px))
  );
  display: grid;
  height: 100%;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  grid-template-rows: var(--month-weekday-height) repeat(var(--month-weeks), minmax(0, 1fr));
}
.month-weekday {
  display: grid;
  place-items: center;
  color: var(--calendar-secondary);
  font-size: var(--text-micro-size);
  font-weight: 600;
  letter-spacing: 0.04em;
  line-height: 1;
}
.month-cell {
  display: grid;
  min-width: 0;
  min-height: 0;
  padding: 2px 3px;
  border-top: 1px solid var(--calendar-app-divider);
}
.month-day {
  --calendar-tile-width: 86px;
  --calendar-tile-height: 64px;
  --calendar-tile-inset-block: max(4px, calc((100% - var(--calendar-tile-height)) / 2));
  --calendar-tile-inset-inline: max(4px, calc((100% - var(--calendar-tile-width)) / 2));
  position: relative;
  isolation: isolate;
  display: flex;
  min-width: 0;
  min-height: 0;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: clamp(1px, 0.6cqh, 4px);
  border-radius: 10px;
  color: var(--calendar-text);
  text-align: center;
  cursor: pointer;
}
.month-day:disabled {
  cursor: default;
}
.month-day::before {
  position: absolute;
  z-index: -1;
  inset-block: var(--calendar-tile-inset-block);
  inset-inline: var(--calendar-tile-inset-inline);
  border-radius: 10px;
  transition:
    background-color 140ms ease,
    box-shadow 140ms ease;
  content: '';
}
@media (hover: hover) {
  .month-day:hover:not([aria-pressed='true']):not(:disabled)::before {
    background: var(--calendar-app-hover);
    transition-duration: 100ms;
  }
  .month-day.outside-month:hover:not(:disabled) .month-number,
  .month-day.outside-month:hover:not(:disabled) .month-day-copy {
    opacity: 0.7;
  }
}
.month-day[aria-pressed='true'] {
  --calendar-tile-width: calc(86px + 8px);
  --calendar-tile-height: calc(64px + 8px);
}
.month-day[aria-pressed='true']::before {
  background: var(--calendar-app-selected);
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--calendar-accent) 26%, transparent);
}
.month-day[aria-pressed='true']:hover::before {
  background: color-mix(in srgb, var(--calendar-accent) 14%, var(--calendar-app-selected));
}
.month-day:active:not(:disabled)::before {
  background: var(--calendar-app-selected);
}
.month-day:focus-visible::before {
  background: var(--calendar-app-selected);
}
.month-day[aria-pressed='true']:not([aria-current='date']) .month-number {
  color: var(--calendar-accent);
  font-weight: 600;
}
.weekend {
  color: var(--calendar-weekend);
}
.month-day-top {
  display: grid;
  width: 100%;
  place-items: center;
}
.month-number {
  font-size: clamp(11px, calc(var(--calendar-day-marker) * 0.62), 19px);
  font-weight: var(--font-weight-medium);
}
.outside-month:not([aria-current='date']) .month-number,
.outside-month .month-day-copy:not(.chinese, .solarTerm) {
  color: var(--calendar-weekend);
}
.month-day.outside-month:not([aria-pressed='true']) .month-number,
.month-day.outside-month:not([aria-pressed='true']) .month-day-copy {
  opacity: 0.48;
}
.month-status {
  position: absolute;
  inset-block-start: calc(var(--calendar-tile-inset-block) + 4px);
  inset-inline-end: calc(var(--calendar-tile-inset-inline) + 4px);
  display: inline-grid;
  place-items: center;
  min-width: clamp(14px, 2.2cqw, 18px);
  padding: 1px clamp(3px, 0.8cqw, 5px);
  border-radius: 999px;
  font-size: clamp(8px, 1.6cqw, 10px);
  font-weight: 700;
  line-height: 1.25;
  letter-spacing: 0;
  background: color-mix(in srgb, currentColor 15%, transparent);
}
.month-status.dayoff {
  color: var(--calendar-dayoff);
}
.month-status.workday {
  color: var(--calendar-workday);
}
.month-day-copy {
  max-width: 100%;
  padding-inline: 1px;
  overflow: hidden;
  color: var(--calendar-secondary);
  font-size: clamp(9px, calc(var(--month-row-height) * 0.25), 11px);
  font-weight: 500;
  line-height: 1.15;
  text-overflow: ellipsis;
  white-space: nowrap;
}
@container calendar-month-pane (max-height: 185px) {
  .calendar-month-grid {
    --month-weekday-height: 14px;
  }
  .month-cell {
    padding-block: 0;
  }
  .month-day {
    gap: 0;
  }
  .month-day-copy {
    line-height: 1.05;
  }
}
.chinese,
.dayoff {
  color: var(--calendar-dayoff);
}
.solarTerm {
  color: var(--calendar-term);
}
.workday {
  color: var(--calendar-workday);
}
.calendar-sidebar {
  min-width: 0;
  min-height: 0;
  border-block-start: 1px solid var(--calendar-app-divider);
  padding-block-start: 7px;
}
.calendar-sidebar-content {
  display: grid;
  color: var(--calendar-text);
  grid-template-columns: minmax(0, 1fr) minmax(0, 1.15fr);
  grid-template-areas: 'selected upcoming' 'events upcoming';
  align-content: start;
  align-items: start;
  gap: clamp(5px, 1.6cqh, 14px) clamp(8px, 2.2cqw, 18px);
}
.calendar-selected {
  grid-area: selected;
  min-width: 0;
}
.calendar-selected h2 {
  color: var(--calendar-text);
  font-size: clamp(21px, 5.2cqh, 34px);
  font-weight: var(--font-weight-medium);
  font-variant-numeric: tabular-nums;
  line-height: 1.14;
  white-space: nowrap;
}
.selected-weekday {
  margin-top: 4px;
  font-size: var(--text-caption-size);
}
.selected-today {
  display: inline-flex;
  width: fit-content;
  align-items: center;
  padding: 2px 8px;
  border-radius: 999px;
  color: var(--calendar-accent);
  background: color-mix(in srgb, var(--calendar-accent) 15%, transparent);
  font-weight: 600;
}
.selected-lunar {
  margin-top: clamp(2px, 0.9cqh, 8px);
}
.selected-year,
.selected-lunar,
.calendar-sidebar-section p {
  color: var(--calendar-secondary);
  font-size: var(--text-micro-size);
  line-height: 1.35;
}
.calendar-sidebar-section {
  min-width: 0;
  font-size: var(--text-caption-size);
  line-height: 1.35;
}
.calendar-events {
  grid-area: events;
}
.calendar-events ul {
  display: flex;
  flex-wrap: wrap;
  column-gap: 9px;
}
.calendar-sidebar-section:last-child {
  grid-area: upcoming;
}
.calendar-sidebar-section h3 {
  margin-bottom: 4px;
  color: var(--calendar-text);
  font-size: var(--text-caption-size);
  font-weight: 600;
}
.calendar-event {
  display: flex;
  align-items: center;
  gap: 4px;
}
.calendar-event::before {
  flex: none;
  width: 4px;
  height: 4px;
  border-radius: 50%;
  background: currentColor;
  content: '';
}
.holiday-summary {
  margin-top: 4px;
}
.holiday-summary strong {
  display: inline-flex;
  min-width: 18px;
  align-items: center;
  justify-content: center;
  padding: 1px 5px;
  margin-inline-end: 4px;
  border-radius: 999px;
  background: color-mix(in srgb, currentColor 15%, transparent);
  font-size: var(--text-micro-size);
  font-weight: 700;
  line-height: 1.35;
}
.calendar-upcoming {
  display: grid;
  align-items: baseline;
  grid-template-columns: max-content minmax(0, 1fr) max-content;
  width: 100%;
  gap: clamp(3px, 1cqw, 7px);
  padding: clamp(2px, 0.75cqh, 6px) 6px;
  margin-inline: -6px;
  border-radius: 7px;
  text-align: start;
  transition: background-color 140ms ease;
}
.calendar-upcoming:hover {
  background: var(--calendar-app-hover);
}
.calendar-upcoming span {
  overflow: hidden;
  font-weight: 500;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.calendar-upcoming time,
.calendar-upcoming small {
  color: var(--calendar-secondary);
  font-size: var(--text-micro-size);
  font-variant-numeric: tabular-nums;
}
@container calendar-detail (max-width: 479px) {
  .calendar-toolbar {
    gap: 4px;
    padding-inline: 9px;
  }
  .calendar-title-button {
    gap: 3px;
    font-size: 15px;
  }
  .calendar-segments button {
    min-width: 29px;
    padding-inline: 5px;
  }
  .calendar-nav {
    gap: 0;
  }
  .calendar-control,
  .calendar-arrows .calendar-control {
    padding-inline: 5px;
  }
  .calendar-arrows .calendar-control {
    width: 24px;
  }
}
@media (pointer: coarse) {
  @container calendar-detail (min-width: 320px) {
    .calendar-title-button,
    .calendar-segments button,
    .calendar-control,
    .calendar-arrows .calendar-control {
      min-width: min(var(--control-size-touch), 11cqw);
      min-height: min(var(--control-size-touch), 11cqw);
    }
  }
}
@container calendar-viewport (min-width: 570px) or ((min-width: 490px) and (max-height: 355px)) {
  .calendar-month-body {
    grid-template-columns: minmax(0, 1fr) clamp(158px, 24cqw, 252px);
    grid-template-rows: minmax(0, 1fr);
  }
  .calendar-sidebar {
    padding: clamp(5px, 2cqh, 16px) 0 0 clamp(8px, 1.65cqw, 16px);
    border-block-start: 0;
    border-inline-start: 1px solid var(--calendar-app-divider);
  }
  .calendar-sidebar-content {
    grid-template-columns: minmax(0, 1fr);
    grid-template-areas: 'selected' 'events' 'upcoming';
  }
}
@container calendar-viewport (max-height: 335px) {
  .calendar-sidebar-content {
    row-gap: 5px;
  }
  .calendar-selected h2 {
    font-size: 19px;
  }
  .selected-weekday {
    margin-top: 0;
  }
  .calendar-upcoming {
    padding-block: 1px;
  }
}
@container calendar-viewport (min-width: 490px) and (max-height: 255px) {
  .calendar-month-body {
    grid-template-columns: minmax(0, 1fr) clamp(214px, 41cqw, 288px);
  }
  .calendar-sidebar-content {
    grid-template-columns: minmax(0, 1fr) minmax(0, 1.3fr);
    grid-template-areas: 'selected upcoming' 'events upcoming';
    column-gap: 5px;
  }
}
@container calendar-viewport (min-width: 570px) and (min-height: 480px) {
  .calendar-sidebar-content {
    row-gap: 17px;
  }
  .calendar-sidebar-section,
  .calendar-sidebar-section h3 {
    font-size: var(--text-control-size);
  }
  .calendar-upcoming {
    padding-block: 6px;
  }
}
@container calendar-detail (min-width: 1000px) {
  .calendar-toolbar {
    gap: clamp(6px, 1cqw, 14px) clamp(10px, 1.2cqw, 18px);
    padding: clamp(4px, 0.8cqh, 8px) clamp(18px, 1.8cqw, 28px) clamp(8px, 1.2cqh, 12px);
  }
  .calendar-title-button {
    min-height: clamp(34px, 4.5cqh, 40px);
    font-size: clamp(19px, 1.6cqw, 24px);
  }
  .calendar-segments button,
  .calendar-control {
    min-height: clamp(28px, 4cqh, 34px);
    font-size: clamp(13px, 1cqw, 15px);
  }
  .calendar-segments button {
    min-width: clamp(50px, 4.2cqw, 64px);
  }
  .calendar-arrows .calendar-control {
    width: clamp(28px, 2.2cqw, 36px);
  }
  .calendar-picker {
    width: clamp(240px, 18cqw, 280px);
    padding: clamp(10px, 1cqw, 14px);
  }
}
@container calendar-viewport (min-width: 900px) and (min-height: 520px) {
  .calendar-month-body {
    grid-template-columns: minmax(0, 1fr) clamp(250px, 23cqw, 420px);
    gap: clamp(18px, 1.8cqw, 30px);
    padding: clamp(4px, 1cqw, 10px) clamp(18px, 1.8cqw, 30px) clamp(16px, 2.4cqh, 26px);
  }
  .calendar-month-grid {
    --month-weekday-height: clamp(28px, 4cqh, 38px);
    --calendar-day-marker: clamp(32px, min(calc(var(--month-row-height) * 0.44), 6.4cqw), 60px);
  }
  .month-weekday {
    font-size: clamp(11px, 1cqw, 13px);
  }
  .month-cell {
    padding: clamp(3px, 0.5cqw, 6px);
  }
  .month-day {
    --calendar-tile-width: clamp(88px, 9.5cqw, 140px);
    --calendar-tile-height: clamp(72px, calc(var(--month-row-height) * 0.66), 112px);
    gap: clamp(2px, 0.8cqh, 7px);
  }
  .month-day[aria-pressed='true'] {
    --calendar-tile-width: calc(clamp(88px, 9.5cqw, 140px) + 10px);
    --calendar-tile-height: calc(clamp(72px, calc(var(--month-row-height) * 0.66), 112px) + 10px);
  }
  .month-day::before {
    border-radius: clamp(10px, 1cqw, 16px);
  }
  .month-number {
    font-size: clamp(16px, calc(var(--calendar-day-marker) * 0.56), 32px);
  }
  .month-day-copy {
    font-size: clamp(11px, calc(var(--month-row-height) * 0.22), 16px);
  }
  .month-status {
    min-width: clamp(18px, 1.6cqw, 22px);
    padding: clamp(1px, 0.2cqh, 2px) clamp(5px, 0.5cqw, 7px);
    font-size: clamp(10px, 0.85cqw, 12px);
  }
  .calendar-sidebar {
    padding: clamp(8px, 2.4cqh, 22px) 0 0 clamp(14px, 1.8cqw, 26px);
  }
  .calendar-selected h2 {
    font-size: clamp(26px, 2.4cqw, 52px);
  }
  .selected-weekday {
    font-size: clamp(12px, 0.95cqw, 15px);
  }
  .selected-year,
  .selected-lunar,
  .calendar-sidebar-section p {
    font-size: clamp(11px, 0.85cqw, 14px);
    line-height: 1.5;
  }
  .calendar-sidebar-section,
  .calendar-sidebar-section h3 {
    font-size: clamp(12px, 0.95cqw, 15px);
  }
  .calendar-upcoming {
    padding-block: clamp(4px, 1cqh, 9px);
  }
}
@keyframes calendar-view-in {
  from {
    opacity: 0.72;
  }
}
@keyframes calendar-picker-in {
  from {
    opacity: 0;
    transform: scale(0.98);
  }
}
@media (prefers-reduced-motion: reduce) {
  .calendar-viewport > *,
  .calendar-picker {
    animation: none;
  }
  .calendar-segments button,
  .month-day::before {
    transition: none;
  }
}
</style>
