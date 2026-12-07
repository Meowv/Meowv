<script setup lang="ts">
import { UiIcon } from '@/shared/icons';
import { intlLocale } from '@/i18n'
import { computed, ref } from 'vue'
import { dateInTimeZone } from '@/shared/time/timeZones'
import {
  addCalendarDays,
  calendarDateKey,
  calendarDayDistance,
  calendarEvents,
  calendarMonth,
  lunarLabel,
  selectCalendarMonth,
  type CalendarEvent,
} from './calendar'

/**
 * 日历详情窗口。
 *
 * 布局、字号与单元格状态遵循参考实现 `CalendarDetailModal.tsx`：左侧月历，
 * 宽窗口下右侧为 340px 节日栏，并提供年/月快速选择。
 */

import type { WidgetDetailEvents, WidgetDetailProps } from '../contract'

defineOptions({ inheritAttrs: false })
const props = defineProps<WidgetDetailProps>()
const emit = defineEmits<WidgetDetailEvents>()

const MIN_YEAR = 1900
const MAX_YEAR = 2100
const selected = ref(props.timeZone ? dateInTimeZone(props.timeZone, new Date()) : new Date())
const added = ref(false)
const pickerOpen = ref(false)
const pickerYear = ref(selected.value.getFullYear())
const chinese = computed(() => props.language === 'zh')
const locale = computed(() => intlLocale(props.language))
const weekdayLabels = computed(() => {
  const format = new Intl.DateTimeFormat(locale.value, { weekday: 'narrow' })
  return Array.from({ length: 7 }, (_, day) => format.format(new Date(2024, 0, 7 + day)))
})
const monthLabels = computed(() => {
  const format = new Intl.DateTimeFormat(locale.value, { month: 'long' })
  return Array.from({ length: 12 }, (_, month) => format.format(new Date(2024, month, 1)))
})

const selectedKey = computed(() => calendarDateKey(selected.value))
/** 「今天」按设置页的时区算，跨时区时才不会高亮错一天。 */
const todayInZone = computed(() => props.timeZone ? dateInTimeZone(props.timeZone, new Date()) : new Date())
const todayKey = computed(() => calendarDateKey(todayInZone.value))
const fullDate = computed(() => new Intl.DateTimeFormat(locale.value, { dateStyle: 'full' }))
const fullDateText = computed(() => fullDate.value.format(selected.value))
const monthTitle = computed(() => selected.value.toLocaleDateString(locale.value, { month: 'long', year: 'numeric' }))
const compactDate = computed(() => selected.value.toLocaleDateString(locale.value, { month: 'long', day: 'numeric' }))
const selectedEvents = computed(() => calendarEvents(selected.value))
const selectedLunar = computed(() => lunarLabel(selected.value, chinese.value))
const canAdd = computed(() => props.host.canAddWidget())
const days = computed(() => calendarMonth(selected.value).map((date) => ({
  date,
  key: calendarDateKey(date),
  events: calendarEvents(date),
  visibleMonth: date.getMonth() === selected.value.getMonth(),
})))

const CATEGORY_DOT: Record<CalendarEvent['kind'], string> = {
  chinese: 'bg-[var(--studio-danger)]', international: 'bg-[var(--studio-info)]', solarTerm: 'bg-[var(--studio-success)]',
}
const CATEGORY_TEXT: Record<CalendarEvent['kind'], string> = {
  chinese: 'text-[var(--studio-danger)]', international: 'text-[var(--studio-info)]', solarTerm: 'text-[var(--studio-success)]',
}

function entries(date: Date, events: CalendarEvent[]) {
  return events.map((event) => ({ ...event, date }))
}

const upcoming = computed(() => {
  const events = Array.from({ length: 221 }, (_, offset) => {
    const date = addCalendarDays(selected.value, offset)
    return entries(date, calendarEvents(date))
  }).flat()
  return {
    all: events.filter((event) => calendarDayDistance(selected.value, event.date) <= 140).slice(0, 12),
    international: events.filter((event) => event.kind === 'international').slice(0, 5),
  }
})
const eventGroups = computed(() => [
  { title: props.t('widget.calendar.thisMonth'), events: days.value.filter((day) => day.visibleMonth).flatMap((day) => entries(day.date, day.events)).slice(0, 10) },
  { title: props.t('widget.calendar.upcoming'), events: upcoming.value.all },
  { title: props.t('widget.calendar.international'), events: upcoming.value.international },
])

function name(event: CalendarEvent): string {
  return event.name[chinese.value ? 0 : 1]
}

function selectDate(date: Date): void {
  if (date.getFullYear() < MIN_YEAR || date.getFullYear() > MAX_YEAR) return
  selected.value = date
  pickerYear.value = date.getFullYear()
  added.value = false
  pickerOpen.value = false
}

function moveMonth(amount: number): void {
  selectDate(selectCalendarMonth(selected.value, selected.value.getFullYear(), selected.value.getMonth() + amount))
}

function selectYearMonth(year: number, month: number): void {
  const maxDay = new Date(year, month + 1, 0).getDate()
  pickerYear.value = year
  selectDate(new Date(year, month, Math.min(selected.value.getDate(), maxDay)))
}

function cellClass(day: { key: string; date: Date; visibleMonth: boolean }): string {
  if (day.key === selectedKey.value) return 'border-[var(--studio-accent)] bg-[var(--studio-selected)]'
  if (day.key === todayKey.value) return 'border-transparent bg-[var(--studio-hover)]'
  if (day.visibleMonth) return 'border-transparent bg-[var(--studio-tile)] hover:bg-[var(--studio-hover)]'
  return 'border-transparent bg-[var(--studio-tile)] text-[var(--text-subtle)] hover:bg-[var(--studio-tile)]'
}

function relativeDays(date: Date): string {
  const distance = calendarDayDistance(todayInZone.value, date)
  if (distance === 0) return props.t('widget.calendar.today')
  const formatter = new Intl.RelativeTimeFormat(locale.value, { numeric: 'auto' })
  return formatter.format(distance, 'day')
}

function addCountdown(): void {
  if (!canAdd.value || added.value) return
  const first = selectedEvents.value[0]
  emit('add-widget', 'countdown', 'medium', {
    widgetType: 'countdown',
    eventName: first ? name(first) : compactDate.value,
    targetDate: calendarDateKey(selected.value),
  })
  added.value = true
}
</script>

<template>
  <div class="calendar-detail studio-scrollbar h-full overflow-y-auto text-[var(--text)]" data-calendar-detail>
    <div class="grid min-h-full grid-cols-1 xl:h-full xl:grid-cols-[minmax(0,1fr)_340px]">
      <main class="min-w-0 p-3 sm:p-4 md:p-5">
        <div class="mb-3 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div class="min-w-0">
            <div class="text-[13px] font-medium text-[var(--text-muted)]">{{ fullDateText }}</div>
            <div class="mt-1 flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <h2 class="text-3xl font-bold tracking-normal text-[var(--text)] sm:text-4xl">{{ selected.getDate() }}</h2>
              <div class="relative">
                <button
                  type="button"
                  class="inline-flex items-center gap-1 rounded-lg bg-[var(--studio-selected)] px-1.5 text-[18px] font-semibold text-[var(--text)] transition-colors hover:bg-[var(--studio-focus)]"
                  :title="t('widget.calendar.chooseMonth')"
                  :aria-expanded="pickerOpen"
                  @click="pickerOpen = !pickerOpen"
                >
                  {{ monthTitle }}
                  <UiIcon name="chevron-down" :size="14" class="text-[var(--studio-accent)]" :class="pickerOpen ? 'rotate-180' : ''" />
                </button>
                <div
                  v-if="pickerOpen"
                  class="absolute left-0 top-full z-30 mt-2 w-[min(268px,calc(100dvw_-_64px))] rounded-2xl p-3 context-menu-glass"
                >
                  <div class="mb-2 flex items-center justify-between">
                    <button
                      type="button"
                      class="flex h-7 w-7 items-center justify-center rounded-lg text-[var(--text-muted)] transition-colors hover:bg-[var(--studio-hover)] hover:text-[var(--text)]"
                      :disabled="pickerYear <= MIN_YEAR"
                      @click="pickerYear = Math.max(MIN_YEAR, pickerYear - 1)"
                    >
                      <UiIcon name="chevron-left" :size="14" />
                    </button>
                    <span class="rounded-lg px-3 py-1 text-[13px] font-semibold text-[var(--text)]">{{ pickerYear }}</span>
                    <button
                      type="button"
                      class="flex h-7 w-7 items-center justify-center rounded-lg text-[var(--text-muted)] transition-colors hover:bg-[var(--studio-hover)] hover:text-[var(--text)]"
                      :disabled="pickerYear >= MAX_YEAR"
                      @click="pickerYear = Math.min(MAX_YEAR, pickerYear + 1)"
                    >
                      <UiIcon name="chevron-right" :size="14" />
                    </button>
                  </div>
                  <div class="grid grid-cols-3 gap-1.5">
                    <button
                      v-for="(label, index) in monthLabels"
                      :key="label"
                      type="button"
                      class="h-9 rounded-lg text-[12px] font-semibold transition-colors"
                      :class="index === selected.getMonth() && pickerYear === selected.getFullYear()
                        ? 'border border-transparent bg-[var(--studio-selected)] text-[var(--text)]'
                        : 'text-[var(--text-secondary)] hover:bg-[var(--studio-hover)] hover:text-[var(--text)]'"
                      @click="selectYearMonth(pickerYear, index)"
                    >{{ label }}</button>
                  </div>
                </div>
              </div>
            </div>
            <span class="text-[13px] text-[var(--text-muted)]">{{ selectedLunar }}</span>
          </div>

          <div class="flex shrink-0 items-center gap-2">
            <button
              type="button"
              class="h-9 w-9 rounded-xl bg-[var(--studio-hover)] text-[var(--text-secondary)] transition-colors hover:bg-[var(--studio-control)] hover:text-[var(--text)]"
              :title="t('widget.calendar.previous')"
              @click="moveMonth(-1)"
            >
              <UiIcon name="chevron-left" :size="16" class="mx-auto" />
            </button>
            <button
              type="button"
              class="inline-flex h-9 items-center gap-2 rounded-xl bg-[var(--studio-hover)] px-3 text-[12px] font-semibold text-[var(--text-secondary)] transition-colors hover:bg-[var(--studio-control)] hover:text-[var(--text)]"
              @click="selectDate(todayInZone)"
            >{{ t('widget.calendar.today') }}</button>
            <button
              type="button"
              class="h-9 w-9 rounded-xl bg-[var(--studio-hover)] text-[var(--text-secondary)] transition-colors hover:bg-[var(--studio-control)] hover:text-[var(--text)]"
              :title="t('widget.calendar.next')"
              @click="moveMonth(1)"
            >
              <UiIcon name="chevron-right" :size="16" class="mx-auto" />
            </button>
          </div>
        </div>

        <div class="rounded-2xl border border-transparent bg-[var(--studio-input-bg)] p-2.5 sm:p-3">
          <div class="mb-2 grid grid-cols-7 gap-1 sm:gap-2">
            <div v-for="(label, index) in weekdayLabels" :key="index" class="h-7 text-center text-[11px] font-semibold text-[var(--text-muted)] sm:text-[12px]">{{ label }}</div>
          </div>
          <div class="grid grid-cols-7 gap-1 sm:gap-2">
            <button
              v-for="day in days"
              :key="day.key"
              type="button"
              class="relative min-h-[46px] min-w-0 rounded-xl border p-1.5 text-left transition-all sm:min-h-[52px] sm:p-2"
              :class="cellClass(day)"
              :aria-label="fullDate.format(day.date)"
              :aria-current="day.key === todayKey ? 'date' : undefined"
              :data-calendar-day="day.key"
              @click="selectDate(day.date)"
            >
              <div class="flex items-start justify-between gap-1">
                <span class="text-[14px] font-semibold leading-none sm:text-[16px]" :class="day.visibleMonth ? 'text-[var(--text)]' : 'text-[var(--text-subtle)]'">
                  {{ day.date.getDate() }}
                </span>
                <span v-if="day.events[0]" class="mt-0.5 h-1.5 w-1.5 shrink-0 rounded-full" :class="CATEGORY_DOT[day.events[0].kind]" />
              </div>
              <div
                class="mt-1.5 truncate text-[10px] font-medium sm:text-[11px]"
                :class="day.key === selectedKey ? 'text-[var(--text)]' : day.events[0] ? CATEGORY_TEXT[day.events[0].kind] : day.visibleMonth ? 'text-[var(--text-muted)]' : 'text-[var(--text-subtle)]'"
              >
                {{ day.events[0] ? name(day.events[0]) : '' }}
              </div>
            </button>
          </div>
        </div>
      </main>

      <aside class="min-w-0 border-t border-transparent bg-[var(--studio-input-bg)] p-3 sm:p-5 xl:min-h-0 xl:overflow-y-auto xl:border-l xl:border-t-0 studio-scrollbar">
        <div class="space-y-5">
          <section>
            <div class="mb-2 flex items-center justify-between gap-3">
              <h3 class="text-[13px] font-bold text-[var(--text)]">{{ t('widget.calendar.selectedDay') }}</h3>
              <span class="text-[11px] text-[var(--text-muted)]">{{ selectedKey }}</span>
            </div>
            <div class="rounded-2xl border border-transparent bg-[var(--studio-tile)] p-4">
              <div class="text-[24px] font-bold leading-none text-[var(--text)]">{{ compactDate }}</div>
              <div class="mt-2 text-[12px] leading-relaxed text-[var(--text-muted)]">{{ selectedLunar }}</div>
              <div class="mt-3 flex flex-wrap gap-2">
                <span v-for="event in selectedEvents" :key="event.name[0] + event.name[1]" class="rounded-full px-2.5 py-1 text-[11px] font-semibold" :class="CATEGORY_TEXT[event.kind] + ' bg-[var(--studio-tile)]'">
                  {{ name(event) }}
                </span>
                <span v-if="!selectedEvents.length" class="text-[12px] text-[var(--text-muted)]">{{ t('widget.calendar.noEvents') }}</span>
              </div>
              <button
                type="button"
                class="mt-4 inline-flex h-9 w-full items-center justify-center gap-2 rounded-xl text-[12px] font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50"
                :class="added ? 'bg-[var(--studio-accent)]/20 text-[var(--studio-accent)]' : 'bg-[var(--studio-hover)] text-[var(--text-secondary)] hover:bg-[var(--studio-control)] hover:text-[var(--text)]'"
                :disabled="added || !canAdd"
                @click="addCountdown"
              >
                {{ added ? t('widget.calendar.countdownAdded') : canAdd ? t('widget.calendar.addCountdown') : t('widget.calendar.desktopFull') }}
              </button>
            </div>
          </section>

          <section v-for="group in eventGroups" :key="group.title">
            <div class="mb-2 flex items-center justify-between gap-3">
              <h3 class="text-[13px] font-bold text-[var(--text)]">{{ group.title }}</h3>
              <span class="text-[11px] text-[var(--text-muted)]">{{ group.events.length }}</span>
            </div>
            <div class="space-y-1 rounded-xl border border-transparent bg-[var(--studio-tile)] p-2">
              <button
                v-for="event in group.events"
                :key="calendarDateKey(event.date) + name(event)"
                type="button"
                class="flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-[var(--studio-hover)]"
                @click="selectDate(event.date)"
              >
                <span class="min-w-0 truncate text-[12px] text-[var(--text-secondary)]">{{ name(event) }}</span>
                <span class="shrink-0 text-[11px] text-[var(--text-muted)]">{{ relativeDays(event.date) }}</span>
              </button>
              <p v-if="!group.events.length" class="px-2 py-2 text-[12px] text-[var(--text-muted)]">{{ t('widget.calendar.noEvents') }}</p>
            </div>
          </section>
        </div>
      </aside>
    </div>
  </div>
</template>
