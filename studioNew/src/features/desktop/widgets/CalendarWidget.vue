<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { calendarDateKey, calendarEvents, calendarMonth } from '../utils/calendar'

const props = defineProps<{
  size: 'small' | 'medium' | 'large' | 'tall' | 'xlarge'
  language: string
  t: (key: string, params?: Record<string, string | number>) => string
}>()

const emit = defineEmits<{ (event: 'open-detail'): void }>()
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
const locale = computed(() => chinese.value ? 'zh-CN' : 'en-US')
const monthLabel = computed(() =>
  new Intl.DateTimeFormat(locale.value, { year: 'numeric', month: 'long' }).format(displayed.value),
)
const dateLine = computed(() =>
  new Intl.DateTimeFormat(locale.value, { month: 'long', day: 'numeric', weekday: 'long' }).format(today.value),
)
const weekdayLabels = computed(() => {
  const formatter = new Intl.DateTimeFormat(locale.value, { weekday: 'narrow' })
  return Array.from({ length: 7 }, (_, day) => formatter.format(new Date(2024, 0, 7 + day)))
})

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
</script>

<template>
  <button
    v-if="size === 'small'"
    type="button"
    class="flex h-full w-full flex-col items-center justify-center gap-0.5"
    :aria-label="t('widget.calendar.detail')"
    @click.stop="emit('open-detail')"
  >
    <span class="text-[28px] font-light leading-none tabular-nums text-white">{{ today.getDate() }}</span>
    <span class="text-[10px] text-white/60">{{ dateLine }}</span>
  </button>

  <div v-else class="flex h-full w-full flex-col px-2 py-1.5">
    <div class="mb-1 flex min-w-0 items-center justify-between gap-1">
      <button type="button" class="rounded px-1 text-white/80" :aria-label="t('widget.calendar.previous')" @click.stop="moveMonth(-1)">‹</button>
      <button
        type="button"
        class="truncate rounded px-1 text-[11px] font-semibold text-white/85"
        :title="t('widget.calendar.today')"
        @click.stop="displayed = today"
      >
        {{ monthLabel }}
      </button>
      <button type="button" class="rounded px-1 text-white/80" :aria-label="t('widget.calendar.next')" @click.stop="moveMonth(1)">›</button>
      <button
        type="button"
        class="rounded px-1 text-[10px] text-white/70 hover:bg-white/10"
        :aria-label="t('widget.calendar.detail')"
        @click.stop="emit('open-detail')"
      >
        {{ t('widget.calendar.detail') }}
      </button>
    </div>

    <div class="grid grid-cols-7 text-center">
      <span v-for="(label, index) in weekdayLabels" :key="index" class="text-[9px] text-white/55">{{ label }}</span>
    </div>
    <div class="grid min-h-0 flex-1 grid-cols-7 grid-rows-6 text-center">
      <span
        v-for="cell in cells"
        :key="cell.key"
        :title="cell.event"
        class="flex min-h-0 items-center justify-center text-[10px] tabular-nums"
        :class="cell.isToday ? 'rounded bg-[#e6793f]/65 font-semibold text-white' : cell.inMonth ? 'text-white/85' : 'text-white/35'"
        :aria-current="cell.isToday ? 'date' : undefined"
      >
        {{ cell.date.getDate() }}
      </span>
    </div>
  </div>
</template>
