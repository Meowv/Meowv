<script setup lang="ts">
import { computed, ref } from 'vue'
import { DESKTOP_LIMITS } from '@/types/desktop'
import { useDesktopStore } from '../stores/desktop'
import { useSettingsStore } from '../stores/settings'
import {
  addCalendarDays,
  calendarDateKey,
  calendarDayDistance,
  calendarEvents,
  calendarMonth,
  lunarLabel,
  selectCalendarMonth,
  type CalendarEvent,
} from '../utils/calendar'

/**
 * Calendar detail window.
 *
 * Layout, type scale and cell states follow the reference `CalendarDetailModal.tsx`: a month grid
 * on the left, a 340px festival sidebar on wide windows, and a year/month quick picker.
 */

defineOptions({ inheritAttrs: false })
const props = defineProps<{ t: (key: string, params?: Record<string, string | number>) => string }>()
const emit = defineEmits<{ edit: [] }>()

const MIN_YEAR = 1900
const MAX_YEAR = 2100
const desktop = useDesktopStore()
const settings = useSettingsStore()
const selected = ref(new Date())
const added = ref(false)
const pickerOpen = ref(false)
const pickerYear = ref(selected.value.getFullYear())
const chinese = computed(() => settings.language === 'zh')
const locale = computed(() => chinese.value ? 'zh-CN' : 'en-US')
const weekdays = computed(() => Array.from({ length: 7 }, (_, day) =>
  new Intl.DateTimeFormat(locale.value, { weekday: chinese.value ? 'short' : 'narrow' }).format(new Date(2024, 0, 7 + day)),
))
const WEEKDAYS_EN = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa']
const WEEKDAYS_ZH = ['日', '一', '二', '三', '四', '五', '六']
const weekdayLabels = computed(() => chinese.value ? WEEKDAYS_ZH : WEEKDAYS_EN)
const MONTHS_EN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const MONTHS_ZH = ['1月', '2月', '3月', '4月', '5月', '6月', '7月', '8月', '9月', '10月', '11月', '12月']

const selectedKey = computed(() => calendarDateKey(selected.value))
const todayKey = calendarDateKey(new Date())
const fullDate = computed(() => new Intl.DateTimeFormat(locale.value, { dateStyle: 'full' }))
const fullDateText = computed(() => fullDate.value.format(selected.value))
const monthTitle = computed(() => chinese.value
  ? `${selected.value.getFullYear()}年${selected.value.getMonth() + 1}月`
  : `${MONTHS_EN[selected.value.getMonth()]} ${selected.value.getFullYear()}`)
const compactDate = computed(() => chinese.value
  ? `${selected.value.getMonth() + 1}月${selected.value.getDate()}日`
  : `${MONTHS_EN[selected.value.getMonth()]} ${selected.value.getDate()}`)
const selectedEvents = computed(() => calendarEvents(selected.value))
const selectedLunar = computed(() => lunarLabel(selected.value, chinese.value))
const canAdd = computed(() => desktop.flatItems.length < DESKTOP_LIMITS.maxItems)
const days = computed(() => calendarMonth(selected.value).map((date) => ({
  date,
  key: calendarDateKey(date),
  events: calendarEvents(date),
  visibleMonth: date.getMonth() === selected.value.getMonth(),
})))

const CATEGORY_DOT: Record<CalendarEvent['kind'], string> = {
  chinese: 'bg-rose-400', international: 'bg-sky-400', solarTerm: 'bg-emerald-400',
}
const CATEGORY_TEXT: Record<CalendarEvent['kind'], string> = {
  chinese: 'text-rose-300', international: 'text-sky-300', solarTerm: 'text-emerald-300',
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
  if (day.key === selectedKey.value) return 'border-red-300/55 bg-red-500/22 shadow-[0_0_0_1px_rgba(252,165,165,0.15),0_14px_40px_rgba(239,68,68,0.12)]'
  if (day.key === todayKey) return 'border-white/18 bg-white/[0.08]'
  if (day.visibleMonth) return 'border-white/[0.06] bg-white/[0.035] hover:border-white/15 hover:bg-white/[0.07]'
  return 'border-white/[0.035] bg-white/[0.018] text-white/25 hover:bg-white/[0.04]'
}

function relativeDays(date: Date): string {
  const distance = calendarDayDistance(new Date(), date)
  if (distance === 0) return props.t('widget.calendar.today')
  const formatter = new Intl.RelativeTimeFormat(locale.value, { numeric: 'auto' })
  return formatter.format(distance, 'day')
}

function addCountdown(): void {
  if (!canAdd.value || added.value) return
  const first = selectedEvents.value[0]
  desktop.saveSnapshot()
  desktop.addWidget('countdown', 'medium', {
    widgetType: 'countdown',
    eventName: first ? name(first) : compactDate.value,
    targetDate: calendarDateKey(selected.value),
  }, desktop.currentPage)
  added.value = true
}
</script>

<template>
  <div class="calendar-detail no-scrollbar h-full overflow-y-auto text-white" data-calendar-detail>
    <div class="grid min-h-full grid-cols-1 xl:h-full xl:grid-cols-[minmax(0,1fr)_340px]">
      <main class="min-w-0 p-3 sm:p-4 md:p-5">
        <div class="mb-3 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div class="min-w-0">
            <div class="text-[13px] font-medium text-white/45">{{ fullDateText }}</div>
            <div class="mt-1 flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <h2 class="text-3xl font-bold tracking-normal text-white sm:text-4xl">{{ selected.getDate() }}</h2>
              <div class="relative">
                <button
                  type="button"
                  class="inline-flex items-center gap-1 rounded-lg text-[18px] font-semibold text-white/80 transition-colors hover:text-white"
                  :title="t('widget.calendar.chooseMonth')"
                  @click="pickerOpen = !pickerOpen"
                >
                  {{ monthTitle }}
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" :class="pickerOpen ? 'rotate-180' : ''">
                    <path d="m6 9 6 6 6-6" />
                  </svg>
                </button>
                <div
                  v-if="pickerOpen"
                  class="absolute left-0 top-full z-30 mt-2 w-[268px] rounded-2xl border border-white/[0.15] p-3 shadow-[0_8px_40px_rgba(0,0,0,0.5)]"
                  style="background: rgba(30, 32, 36, 0.95); backdrop-filter: saturate(180%) blur(40px)"
                >
                  <div class="mb-2 flex items-center justify-between">
                    <button
                      type="button"
                      class="flex h-7 w-7 items-center justify-center rounded-lg text-white/50 transition-colors hover:bg-white/10 hover:text-white"
                      :disabled="pickerYear <= MIN_YEAR"
                      @click="pickerYear = Math.max(MIN_YEAR, pickerYear - 1)"
                    >
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m15 18-6-6 6-6" /></svg>
                    </button>
                    <span class="rounded-lg px-3 py-1 text-[13px] font-semibold text-white/90">{{ pickerYear }}</span>
                    <button
                      type="button"
                      class="flex h-7 w-7 items-center justify-center rounded-lg text-white/50 transition-colors hover:bg-white/10 hover:text-white"
                      :disabled="pickerYear >= MAX_YEAR"
                      @click="pickerYear = Math.min(MAX_YEAR, pickerYear + 1)"
                    >
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m9 18 6-6-6-6" /></svg>
                    </button>
                  </div>
                  <div class="grid grid-cols-3 gap-1.5">
                    <button
                      v-for="(label, index) in (chinese ? MONTHS_ZH : MONTHS_EN)"
                      :key="label"
                      type="button"
                      class="h-9 rounded-lg text-[12px] font-semibold transition-colors"
                      :class="index === selected.getMonth() && pickerYear === selected.getFullYear()
                        ? 'border border-red-300/55 bg-red-500/22 text-white'
                        : 'text-white/65 hover:bg-white/10 hover:text-white'"
                      @click="selectYearMonth(pickerYear, index)"
                    >{{ label }}</button>
                  </div>
                </div>
              </div>
            </div>
            <span class="text-[13px] text-white/42">{{ selectedLunar }}</span>
          </div>

          <div class="flex shrink-0 items-center gap-2">
            <button
              type="button"
              class="h-9 w-9 rounded-xl bg-white/[0.07] text-white/65 transition-colors hover:bg-white/15 hover:text-white"
              :title="t('widget.calendar.previous')"
              @click="moveMonth(-1)"
            >
              <svg class="mx-auto" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m15 18-6-6 6-6" /></svg>
            </button>
            <button
              type="button"
              class="inline-flex h-9 items-center gap-2 rounded-xl bg-white/[0.07] px-3 text-[12px] font-semibold text-white/70 transition-colors hover:bg-white/15 hover:text-white"
              @click="selectDate(new Date())"
            >{{ t('widget.calendar.today') }}</button>
            <button
              type="button"
              class="h-9 w-9 rounded-xl bg-white/[0.07] text-white/65 transition-colors hover:bg-white/15 hover:text-white"
              :title="t('widget.calendar.next')"
              @click="moveMonth(1)"
            >
              <svg class="mx-auto" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m9 18 6-6-6-6" /></svg>
            </button>
          </div>
        </div>

        <div class="rounded-2xl border border-white/[0.08] bg-black/18 p-2.5 sm:p-3">
          <div class="mb-2 grid grid-cols-7 gap-1 sm:gap-2">
            <div v-for="label in weekdayLabels" :key="label" class="h-7 text-center text-[11px] font-semibold text-white/38 sm:text-[12px]">{{ label }}</div>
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
                <span class="text-[14px] font-semibold leading-none sm:text-[16px]" :class="day.visibleMonth ? 'text-white/90' : 'text-white/28'">
                  {{ day.date.getDate() }}
                </span>
                <span v-if="day.events[0]" class="mt-0.5 h-1.5 w-1.5 shrink-0 rounded-full" :class="CATEGORY_DOT[day.events[0].kind]" />
              </div>
              <div
                class="mt-1.5 truncate text-[10px] font-medium sm:text-[11px]"
                :class="day.key === selectedKey ? 'text-white/95' : day.events[0] ? CATEGORY_TEXT[day.events[0].kind] : day.visibleMonth ? 'text-white/38' : 'text-white/18'"
              >
                {{ day.events[0] ? name(day.events[0]) : '' }}
              </div>
            </button>
          </div>
        </div>
      </main>

      <aside class="min-w-0 border-t border-white/10 bg-black/18 p-3 sm:p-5 xl:min-h-0 xl:overflow-y-auto xl:border-l xl:border-t-0 no-scrollbar">
        <div class="space-y-5">
          <section>
            <div class="mb-2 flex items-center justify-between gap-3">
              <h3 class="text-[13px] font-bold text-white/85">{{ chinese ? '当天详情' : 'Selected Day' }}</h3>
              <span class="text-[11px] text-white/35">{{ selectedKey }}</span>
            </div>
            <div class="rounded-2xl border border-white/[0.08] bg-white/[0.04] p-4">
              <div class="text-[24px] font-bold leading-none text-white">{{ compactDate }}</div>
              <div class="mt-2 text-[12px] leading-relaxed text-white/48">{{ selectedLunar }}</div>
              <div class="mt-3 flex flex-wrap gap-2">
                <span v-for="event in selectedEvents" :key="event.name[0] + event.name[1]" class="rounded-full px-2.5 py-1 text-[11px] font-semibold" :class="CATEGORY_TEXT[event.kind] + ' bg-white/[0.06]'">
                  {{ name(event) }}
                </span>
                <span v-if="!selectedEvents.length" class="text-[12px] text-white/35">{{ chinese ? '暂无节日或节气' : 'No festival or solar term' }}</span>
              </div>
              <button
                type="button"
                class="mt-4 inline-flex h-9 w-full items-center justify-center gap-2 rounded-xl text-[12px] font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50"
                :class="added ? 'bg-[#72d565]/20 text-[#9ae88f]' : 'bg-white/[0.07] text-white/70 hover:bg-white/15 hover:text-white'"
                :disabled="added || !canAdd"
                @click="addCountdown"
              >
                {{ added ? t('widget.calendar.countdownAdded') : canAdd ? t('widget.calendar.addCountdown') : t('widget.calendar.desktopFull') }}
              </button>
            </div>
          </section>

          <section v-for="group in eventGroups" :key="group.title">
            <div class="mb-2 flex items-center justify-between gap-3">
              <h3 class="text-[13px] font-bold text-white/85">{{ group.title }}</h3>
              <span class="text-[11px] text-white/35">{{ group.events.length }}</span>
            </div>
            <div class="space-y-1 rounded-xl border border-white/[0.06] bg-white/[0.02] p-2">
              <button
                v-for="event in group.events"
                :key="calendarDateKey(event.date) + name(event)"
                type="button"
                class="flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-white/[0.07]"
                @click="selectDate(event.date)"
              >
                <span class="min-w-0 truncate text-[12px] text-white/80">{{ name(event) }}</span>
                <span class="shrink-0 text-[11px] text-white/35">{{ relativeDays(event.date) }}</span>
              </button>
              <p v-if="!group.events.length" class="px-2 py-2 text-[12px] text-white/35">{{ t('widget.calendar.noEvents') }}</p>
            </div>
          </section>
        </div>
      </aside>
    </div>
  </div>
</template>
