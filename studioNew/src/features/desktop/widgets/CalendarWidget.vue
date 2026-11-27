<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'

/**
 * Calendar.
 *
 * `medium` is the month grid from the original: header with year/month, weekday row, day cells with
 * today accented. `small` collapses to the current date, because a 2×1 cell cannot hold a grid.
 *
 * Weeks start on Monday — the Chinese convention the original follows in `utils/calendar.ts`.
 */

const props = defineProps<{
  size: 'small' | 'medium' | 'large' | 'tall' | 'xlarge'
  language: string
  t: (key: string, params?: Record<string, string | number>) => string
}>()

const emit = defineEmits<{ (event: 'open-detail'): void }>()

const today = ref(new Date())
let timer: ReturnType<typeof setInterval> | null = null

onMounted(() => {
  // Roll over at midnight without re-rendering every second.
  timer = setInterval(() => {
    const next = new Date()
    if (next.getDate() !== today.value.getDate()) today.value = next
  }, 60_000)
})

onBeforeUnmount(() => {
  if (timer !== null) clearInterval(timer)
})

const locale = computed(() => (props.language.startsWith('zh') ? 'zh-CN' : 'en-US'))

const monthLabel = computed(() =>
  new Intl.DateTimeFormat(locale.value, { year: 'numeric', month: 'long' }).format(today.value),
)

const weekdayLabels = computed(() => {
  // 2024-01-01 was a Monday, so it is a stable base for a Monday-first header row.
  const formatter = new Intl.DateTimeFormat(locale.value, { weekday: 'narrow' })
  return Array.from({ length: 7 }, (_, index) => formatter.format(new Date(2024, 0, 1 + index)))
})

interface DayCell {
  key: string
  day: number
  inMonth: boolean
  isToday: boolean
}

const cells = computed<DayCell[]>(() => {
  const year = today.value.getFullYear()
  const month = today.value.getMonth()
  const first = new Date(year, month, 1)

  // Monday-first offset: JS Sunday is 0, so shift it to 6.
  const offset = (first.getDay() + 6) % 7
  const daysInMonth = new Date(year, month + 1, 0).getDate()
  const result: DayCell[] = []

  for (let i = 0; i < offset; i++) {
    const date = new Date(year, month, i - offset + 1)
    result.push({ key: `prev-${i}`, day: date.getDate(), inMonth: false, isToday: false })
  }

  for (let day = 1; day <= daysInMonth; day++) {
    result.push({
      key: `cur-${day}`,
      day,
      inMonth: true,
      isToday: day === today.value.getDate(),
    })
  }

  // Pad to a full 6-week grid so the tile height never jumps between months.
  let nextDay = 1
  while (result.length % 7 !== 0 || result.length < 42) {
    result.push({ key: `next-${nextDay}`, day: nextDay, inMonth: false, isToday: false })
    nextDay += 1
    if (result.length >= 42) break
  }

  return result
})

const dateLine = computed(() => new Intl.DateTimeFormat(locale.value, { month: 'long', day: 'numeric', weekday: 'long' }).format(today.value))
</script>

<template>
  <div v-if="size === 'small'" class="flex h-full w-full flex-col items-center justify-center gap-0.5">
    <span class="text-[28px] font-light leading-none tabular-nums text-white">{{ today.getDate() }}</span>
    <span class="text-[10px] text-white/45">{{ dateLine }}</span>
  </div>

  <div v-else class="flex h-full w-full flex-col px-3 py-2.5">
    <div class="mb-1 flex items-baseline justify-between">
      <span class="text-[12px] font-semibold text-white/85">{{ monthLabel }}</span>
      <button
        type="button"
        class="rounded px-1 text-[10px] text-white/30 transition-colors hover:text-white/70"
        :aria-label="t('widget.calendar.detail')"
        @click.stop="emit('open-detail')"
      >
        {{ t('widget.calendar.today') }}
      </button>
    </div>

    <div class="grid grid-cols-7 gap-y-0.5 text-center">
      <span v-for="(label, index) in weekdayLabels" :key="index" class="text-[9px] text-white/30">{{ label }}</span>
      <span
        v-for="cell in cells"
        :key="cell.key"
        class="flex h-[18px] items-center justify-center text-[10px] tabular-nums"
        :class="
          cell.isToday
            ? 'mx-auto w-[18px] rounded-full bg-[#e6793f] font-semibold text-white'
            : cell.inMonth
              ? 'text-white/80'
              : 'text-white/20'
        "
      >
        {{ cell.day }}
      </span>
    </div>
  </div>
</template>
