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

defineOptions({ inheritAttrs: false })
const props = defineProps<{ t: (key: string, params?: Record<string, string | number>) => string }>()
const emit = defineEmits<{ edit: [] }>()

const MIN_YEAR = 1900
const MAX_YEAR = 2100
const desktop = useDesktopStore()
const settings = useSettingsStore()
const selected = ref(new Date())
const added = ref(false)
const chinese = computed(() => settings.language === 'zh')
const locale = computed(() => chinese.value ? 'zh-CN' : 'en-US')
const weekdays = computed(() => Array.from({ length: 7 }, (_, day) =>
  new Intl.DateTimeFormat(locale.value, { weekday: 'short' }).format(new Date(2024, 0, 7 + day)),
))
const monthKey = computed(() => calendarDateKey(selected.value).slice(0, 7))
const selectedKey = computed(() => calendarDateKey(selected.value))
const todayKey = calendarDateKey(new Date())
const fullDate = computed(() => new Intl.DateTimeFormat(locale.value, { dateStyle: 'full' }))
const selectedEvents = computed(() => calendarEvents(selected.value))
const selectedLunar = computed(() => lunarLabel(selected.value, chinese.value))
const canAdd = computed(() => desktop.flatItems.length < DESKTOP_LIMITS.maxItems)
const days = computed(() => calendarMonth(selected.value).map((date) => ({
  date,
  key: calendarDateKey(date),
  events: calendarEvents(date),
  visibleMonth: date.getMonth() === selected.value.getMonth(),
})))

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
  { title: 'widget.calendar.thisMonth', events: days.value.filter((day) => day.visibleMonth).flatMap((day) => entries(day.date, day.events)).slice(0, 10) },
  { title: 'widget.calendar.upcoming', events: upcoming.value.all },
  { title: 'widget.calendar.international', events: upcoming.value.international },
])

function name(event: CalendarEvent): string {
  return event.name[chinese.value ? 0 : 1]
}

function selectDate(date: Date): void {
  if (date.getFullYear() < MIN_YEAR || date.getFullYear() > MAX_YEAR) return
  selected.value = date
  added.value = false
}

function moveMonth(amount: number): void {
  selectDate(selectCalendarMonth(selected.value, selected.value.getFullYear(), selected.value.getMonth() + amount))
}

function changeMonth(event: Event): void {
  const value = (event.target as HTMLInputElement).value
  if (!/^\d{4}-\d{2}$/.test(value)) return
  selectDate(selectCalendarMonth(selected.value, Number(value.slice(0, 4)), Number(value.slice(5)) - 1))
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
  const shortDate = new Intl.DateTimeFormat(locale.value, { month: 'short', day: 'numeric' })
  const date = addCalendarDays(selected.value, 0)
  desktop.saveSnapshot()
  desktop.addWidget('countdown', 'medium', {
    widgetType: 'countdown',
    eventName: first ? name(first) : shortDate.format(date),
    targetDate: date.toISOString(),
  }, desktop.currentPage)
  added.value = true
}
</script>

<template>
  <div class="calendar-detail h-full overflow-y-auto p-3 text-white sm:p-4" data-calendar-detail>
    <div class="calendar-panels grid gap-4">
      <section class="min-w-0">
        <div class="mb-3 flex flex-wrap items-center justify-between gap-2">
          <button type="button" class="rounded-lg bg-white/10 px-2 py-1 text-xs" @click="emit('edit')">{{ t('desktop.editItem') }}</button>
          <button type="button" class="rounded-lg bg-white/10 px-2 py-1" :aria-label="t('widget.calendar.previous')" @click="moveMonth(-1)">‹</button>
          <input type="month" class="min-w-0 rounded-lg bg-white/10 px-2 py-1 text-sm" :aria-label="t('widget.calendar.chooseMonth')" :value="monthKey" :min="`${MIN_YEAR}-01`" :max="`${MAX_YEAR}-12`" @change="changeMonth" />
          <button type="button" class="rounded-lg bg-white/10 px-2 py-1" :aria-label="t('widget.calendar.next')" @click="moveMonth(1)">›</button>
          <button type="button" class="rounded-lg bg-white/10 px-2 py-1 text-xs" @click="selectDate(new Date())">{{ t('widget.calendar.today') }}</button>
        </div>

        <div class="grid grid-cols-7 gap-1">
          <span v-for="(weekday, index) in weekdays" :key="index" class="pb-1 text-center text-[11px] text-white/55">{{ weekday }}</span>
          <button
            v-for="day in days"
            :key="day.key"
            type="button"
            class="flex min-h-11 min-w-0 flex-col items-start overflow-hidden rounded-md border border-white/10 bg-white/5 p-1 text-left aria-pressed:border-[#72d565] aria-pressed:bg-[#72d565]/15"
            :class="day.visibleMonth ? '' : 'text-white/45'"
            :aria-label="fullDate.format(day.date)"
            :aria-pressed="day.key === selectedKey"
            :aria-current="day.key === todayKey ? 'date' : undefined"
            :data-calendar-day="day.key"
            @click="selectDate(day.date)"
          >
            <span class="text-sm tabular-nums">{{ day.date.getDate() }}</span>
            <span v-if="day.events[0]" class="w-full truncate text-[9px] text-[#b9ecab]">{{ name(day.events[0]) }}</span>
          </button>
        </div>
      </section>

      <div class="min-w-0 space-y-3">
        <section class="space-y-1 rounded-xl border border-white/10 bg-white/5 p-3" aria-live="polite">
          <h2 class="text-[15px] font-semibold">{{ fullDate.format(selected) }}</h2>
          <p class="text-xs text-white/65">{{ selectedLunar }}</p>
          <p v-if="selectedEvents.length" class="text-xs text-[#b9ecab]">{{ selectedEvents.map(name).join(' · ') }}</p>
          <button type="button" :disabled="added || !canAdd" class="mt-2 rounded-lg bg-white/15 px-3 py-1.5 text-xs disabled:opacity-60" @click="addCountdown">
            {{ t(added ? 'widget.calendar.countdownAdded' : canAdd ? 'widget.calendar.addCountdown' : 'widget.calendar.desktopFull') }}
          </button>
        </section>
        <section v-for="group in eventGroups" :key="group.title" class="rounded-xl border border-white/10 bg-white/5 p-3">
          <h3 class="mb-1 text-xs font-semibold">{{ t(group.title) }}</h3>
          <ul v-if="group.events.length">
            <li v-for="event in group.events" :key="calendarDateKey(event.date) + name(event)" class="flex items-center justify-between gap-2 border-b border-white/5 py-1 text-xs last:border-0">
              <button type="button" class="min-w-0 truncate text-left hover:underline" @click="selectDate(event.date)">{{ name(event) }}</button>
              <span class="shrink-0 text-white/60">{{ relativeDays(event.date) }}</span>
            </li>
          </ul>
          <p v-else class="text-xs text-white/55">{{ t('widget.calendar.noEvents') }}</p>
        </section>
      </div>
    </div>
  </div>
</template>

<style scoped>
.calendar-detail {
  container-type: inline-size;
  color-scheme: dark;
}

@container (min-width: 650px) {
  .calendar-panels {
    grid-template-columns: minmax(0, 1.5fr) minmax(0, 1fr);
  }
}
</style>
