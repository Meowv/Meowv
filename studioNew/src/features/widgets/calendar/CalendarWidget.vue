<script setup lang="ts">
import { UiIcon } from '@/shared/icons';
import type { WidgetCardProps } from '../contract'
import { previewDate } from '../runtime/previewDate'
import { intlLocale } from '@/i18n'
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { calendarDateKey, calendarEvents, calendarMonth } from './calendar'
import { dateInTimeZone } from '@/shared/time/timeZones'

/**
 * 日历组件。
 *
 * 布局与字号来自参考实现 `CalendarWidget.tsx`：`small` 为 38px 日期数字加星期，
 * `medium` 为 7×6 月历，今天用红色标记。
 */

const props = defineProps<WidgetCardProps>()


/** 「今天」按设置页的时区算，跨时区时才不会高亮错一天。 */
function todayInZone(): Date {
  return props.timeZone ? dateInTimeZone(props.timeZone, new Date()) : new Date()
}

const today = ref(props.preview ? new Date(previewDate()) : todayInZone())
const displayed = ref(today.value)
let timer: ReturnType<typeof setInterval> | undefined

onMounted(() => {
  if (props.preview) return
  timer = setInterval(() => {
    const next = todayInZone()
    if (calendarDateKey(next) === calendarDateKey(today.value)) return
    const showingCurrentMonth = displayed.value.getMonth() === today.value.getMonth()
      && displayed.value.getFullYear() === today.value.getFullYear()
    today.value = next
    if (showingCurrentMonth) displayed.value = next
  }, 60_000)
})

onBeforeUnmount(() => clearInterval(timer))

const chinese = computed(() => props.language.startsWith('zh'))
const locale = computed(() => intlLocale(props.language))
const weekdayLabels = computed(() => {
  const format = new Intl.DateTimeFormat(locale.value, { weekday: 'narrow' })
  return Array.from({ length: 7 }, (_, day) => format.format(new Date(2024, 0, 7 + day)))
})

const monthFormat = computed(() => new Intl.DateTimeFormat(locale.value, { month: 'long', year: 'numeric' }))
const monthText = computed(() => monthFormat.value.format(today.value))
const detailText = computed(() => today.value.toLocaleDateString(locale.value, { month: 'short', day: 'numeric' }))
const dayOfWeek = computed(() => today.value.toLocaleDateString(locale.value, { weekday: 'long' }))
const monthLabel = computed(() => monthFormat.value.format(displayed.value))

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
  <!-- small（1×2）：日期数字 + 月/日列 -->
  <div v-if="size === 'small'" class="flex h-full w-full select-none items-center justify-center overflow-hidden">
    <div class="flex shrink-0 flex-col items-center" :style="{ marginRight: '10px' }">
      <span class="text-[38px] font-[200] leading-none text-[var(--text)]">{{ today.getDate() }}</span>
      <span class="text-[11px] font-semibold leading-none text-[var(--studio-danger)]" :style="{ marginTop: '4px' }">{{ dayOfWeek }}</span>
    </div>
    <div class="flex min-w-0 flex-col justify-between" :style="{ height: '42px' }">
      <span class="truncate text-[18px] font-semibold leading-none text-[var(--text)]">{{ monthText }}</span>
      <span class="truncate text-[13px] leading-none text-[var(--text-muted)]">{{ detailText }}</span>
    </div>
  </div>

  <!-- medium（2×2）：月历 -->
  <div v-else class="flex h-full w-full select-none flex-col overflow-hidden px-3 py-2">
    <div class="mb-1.5 flex shrink-0 items-center justify-between">
      <button
        type="button"
        class="flex h-6 w-6 items-center justify-center rounded-full text-[var(--text-muted)] transition-colors hover:bg-[var(--studio-control)] hover:text-[var(--text)]"
        :title="t('widget.calendar.previous')"
        :aria-label="t('widget.calendar.previous')"
        @click.stop="moveMonth(-1)"
      >
        <UiIcon name="chevron-left" :size="12" />
      </button>
      <button
        type="button"
        class="truncate px-1 text-[13px] font-semibold text-[var(--text)] transition-colors hover:text-[var(--text)]"
        :title="t('widget.calendar.today')"
        @click.stop="goToToday"
      >
        {{ monthLabel }}
      </button>
      <button
        type="button"
        class="flex h-6 w-6 items-center justify-center rounded-full text-[var(--text-muted)] transition-colors hover:bg-[var(--studio-control)] hover:text-[var(--text)]"
        :title="t('widget.calendar.next')"
        :aria-label="t('widget.calendar.next')"
        @click.stop="moveMonth(1)"
      >
        <UiIcon name="chevron-right" :size="12" />
      </button>
    </div>

    <div class="mb-0.5 grid shrink-0 grid-cols-7 gap-0">
      <div v-for="(label, index) in weekdayLabels" :key="index" class="text-center text-[10px] font-medium text-[var(--text-muted)]">{{ label }}</div>
    </div>

    <div class="grid min-h-0 flex-1 grid-cols-7 grid-rows-6 gap-[1px]">
      <div
        v-for="cell in cells"
        :key="cell.key"
        :title="cell.event"
        class="mx-auto flex h-full w-full min-w-0 max-w-[30px] flex-col items-center justify-center rounded-lg transition-colors"
        :class="cell.isToday
          ? 'bg-[var(--studio-accent)] font-bold text-[var(--studio-accent-ink)]'
          : cell.inMonth ? 'text-[var(--text-secondary)] hover:bg-[var(--studio-hover)]' : 'text-[var(--text-subtle)]'"
        :aria-current="cell.isToday ? 'date' : undefined"
      >
        <span class="text-[13px] leading-none">{{ cell.date.getDate() }}</span>
      </div>
    </div>
  </div>
</template>
