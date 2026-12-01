<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { calendarDateKey, calendarEvents, calendarMonth } from '../utils/calendar'

/**
 * Calendar widget.
 *
 * Layout and type scale come from the reference `CalendarWidget.tsx`: a 38px day numeral with the
 * weekday underneath for `small`, and a 7×6 month grid with a red "today" pill for `medium`.
 */

const props = defineProps<{
  size: 'small' | 'medium' | 'large' | 'tall' | 'xlarge'
  language: string
  t: (key: string, params?: Record<string, string | number>) => string
}>()

const WEEK_DAYS_EN = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa']
const WEEK_DAYS_ZH = ['日', '一', '二', '三', '四', '五', '六']
const WEEKDAY_LONG_ZH = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']
const WEEKDAY_LONG_EN = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

const today = ref(new Date())
const displayed = ref(today.value)
let timer: ReturnType<typeof setInterval> | undefined

onMounted(() => {
  timer = setInterval(() => {
    const next = new Date()
    if (calendarDateKey(next) === calendarDateKey(today.value)) return
    const showingCurrentMonth = displayed.value.getMonth() === today.value.getMonth()
      && displayed.value.getFullYear() === today.value.getFullYear()
    today.value = next
    if (showingCurrentMonth) displayed.value = next
  }, 60_000)
})

onBeforeUnmount(() => clearInterval(timer))

const chinese = computed(() => props.language.startsWith('zh'))
const weekdayLabels = computed(() => chinese.value ? WEEK_DAYS_ZH : WEEK_DAYS_EN)

const monthText = computed(() => chinese.value
  ? `${today.value.getFullYear()}年${today.value.getMonth() + 1}月`
  : today.value.toLocaleDateString('en-US', { month: 'long', year: 'numeric' }))
const detailText = computed(() => today.value.toLocaleDateString(chinese.value ? 'zh-CN' : 'en-US', {
  month: chinese.value ? 'numeric' : 'short',
  day: 'numeric',
}))
const dayOfWeek = computed(() => (chinese.value ? WEEKDAY_LONG_ZH : WEEKDAY_LONG_EN)[today.value.getDay()]!)

const monthLabel = computed(() => chinese.value
  ? `${displayed.value.getFullYear()}年${displayed.value.getMonth() + 1}月`
  : displayed.value.toLocaleDateString('en-US', { month: 'long', year: 'numeric' }))

const cells = computed(() => calendarMonth(displayed.value).map((date) => {
  const key = calendarDateKey(date)
  return {
    key,
    date,
    inMonth: date.getMonth() === displayed.value.getMonth(),
    isToday: key === calendarDateKey(today.value),
    event: calendarEvents(date)[0]?.name[chinese.value ? 0 : 1],
  }
}))

function moveMonth(amount: number): void {
  displayed.value = new Date(displayed.value.getFullYear(), displayed.value.getMonth() + amount, 1)
}

function goToToday(): void {
  displayed.value = today.value
}
</script>

<template>
  <!-- small (1×2): day numeral + month / date column -->
  <div v-if="size === 'small'" class="flex h-full w-full select-none items-center justify-center overflow-hidden">
    <div class="flex shrink-0 flex-col items-center" :style="{ marginRight: '10px' }">
      <span class="text-[38px] font-[200] leading-none text-white">{{ today.getDate() }}</span>
      <span class="text-[11px] font-semibold leading-none text-red-400" :style="{ marginTop: '4px' }">{{ dayOfWeek }}</span>
    </div>
    <div class="flex min-w-0 flex-col justify-between" :style="{ height: '42px' }">
      <span class="truncate text-[18px] font-semibold leading-none text-white/90">{{ monthText }}</span>
      <span class="truncate text-[13px] leading-none text-white/40">{{ detailText }}</span>
    </div>
  </div>

  <!-- medium (2×2): month grid -->
  <div v-else class="flex h-full w-full select-none flex-col overflow-hidden px-3 py-2">
    <div class="mb-1.5 flex shrink-0 items-center justify-between">
      <button
        type="button"
        class="flex h-6 w-6 items-center justify-center rounded-full text-white/50 transition-colors hover:bg-white/15 hover:text-white"
        :title="t('widget.calendar.previous')"
        :aria-label="t('widget.calendar.previous')"
        @click.stop="moveMonth(-1)"
      >
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><path d="m15 18-6-6 6-6" /></svg>
      </button>
      <button
        type="button"
        class="truncate px-1 text-[13px] font-semibold text-white/90 transition-colors hover:text-white"
        :title="t('widget.calendar.today')"
        @click.stop="goToToday"
      >
        {{ monthLabel }}
      </button>
      <button
        type="button"
        class="flex h-6 w-6 items-center justify-center rounded-full text-white/50 transition-colors hover:bg-white/15 hover:text-white"
        :title="t('widget.calendar.next')"
        :aria-label="t('widget.calendar.next')"
        @click.stop="moveMonth(1)"
      >
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><path d="m9 18 6-6-6-6" /></svg>
      </button>
    </div>

    <div class="mb-0.5 grid shrink-0 grid-cols-7 gap-0">
      <div v-for="label in weekdayLabels" :key="label" class="text-center text-[10px] font-medium text-white/40">{{ label }}</div>
    </div>

    <div class="grid min-h-0 flex-1 grid-cols-7 grid-rows-6 gap-[1px]">
      <div
        v-for="cell in cells"
        :key="cell.key"
        :title="cell.event"
        class="mx-auto flex h-full w-full min-w-0 max-w-[30px] flex-col items-center justify-center rounded-lg transition-colors"
        :class="cell.isToday
          ? 'bg-red-500 font-bold text-white'
          : cell.inMonth ? 'text-white/80 hover:bg-white/10' : 'text-white/20'"
        :aria-current="cell.isToday ? 'date' : undefined"
      >
        <span class="text-[13px] leading-none">{{ cell.date.getDate() }}</span>
      </div>
    </div>
  </div>
</template>
