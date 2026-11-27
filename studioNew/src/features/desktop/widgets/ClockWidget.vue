<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import type { ClockWidgetConfig } from '@/types/desktop'

/**
 * Clock.
 *
 * `medium` renders the analog face the original uses (see the Phase 0 baseline screenshot: a white
 * dial with ticks and three hands). `small` is a digital strip, because a 2×1 cell has no room for a
 * legible dial.
 *
 * A configured timezone is honoured via `Intl.DateTimeFormat` with `timeZone`, so the hands show the
 * requested city's wall-clock time rather than the browser's.
 */

const props = defineProps<{
  size: 'small' | 'medium' | 'large' | 'tall' | 'xlarge'
  config?: ClockWidgetConfig
  t: (key: string, params?: Record<string, string | number>) => string
}>()

const now = ref(new Date())
let timer: ReturnType<typeof setInterval> | null = null

onMounted(() => {
  timer = setInterval(() => {
    now.value = new Date()
  }, 1000)
})

onBeforeUnmount(() => {
  if (timer !== null) clearInterval(timer)
})

const timeZone = computed(() => props.config?.timezone || undefined)

/** Wall-clock parts in the configured zone. */
const parts = computed(() => {
  const formatter = new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
    ...(timeZone.value ? { timeZone: timeZone.value } : {}),
  })
  const [hour = '0', minute = '0', second = '0'] = formatter.format(now.value).split(':')
  return { hour: Number(hour), minute: Number(minute), second: Number(second) }
})

const digital = computed(() => {
  const { hour, minute } = parts.value
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`
})

const secondsText = computed(() => String(parts.value.second).padStart(2, '0'))

const dateText = computed(() => {
  const locale = props.t('common.appName') === 'Meowv Studio' ? undefined : undefined
  void locale
  return new Intl.DateTimeFormat('zh-CN', {
    month: 'long',
    day: 'numeric',
    weekday: 'short',
    ...(timeZone.value ? { timeZone: timeZone.value } : {}),
  }).format(now.value)
})

const tzLabel = computed(() => {
  if (!timeZone.value) return ''
  return timeZone.value.split('/').pop()?.replace(/_/g, ' ') ?? timeZone.value
})

/** Hand angles: 30° per hour, 6° per minute/second. */
const hourAngle = computed(() => ((parts.value.hour % 12) + parts.value.minute / 60) * 30)
const minuteAngle = computed(() => (parts.value.minute + parts.value.second / 60) * 6)
const secondAngle = computed(() => parts.value.second * 6)

const ticks = Array.from({ length: 60 }, (_, index) => index)
</script>

<template>
  <!-- Small: digital strip with seconds, matching the original's compact variant. -->
  <div v-if="size === 'small'" class="flex h-full w-full items-center justify-center gap-2 px-3">
    <span class="text-[26px] font-light leading-none tabular-nums text-white">{{ digital }}</span>
    <span class="text-[12px] tabular-nums text-white/35">{{ secondsText }}</span>
    <span v-if="tzLabel" class="ml-auto text-[10px] uppercase tracking-wide text-white/30">{{ tzLabel }}</span>
  </div>

  <!-- Medium and up: analog dial.
       Drawn as SVG rather than CSS-rotated spans: the tick marks need exact geometry, and CSS
       transform-origin arithmetic on absolutely-positioned children is easy to get subtly wrong
       (which is exactly what happened on the first pass). -->
  <div v-else class="flex h-full w-full flex-col items-center justify-center gap-1.5 px-2">
    <svg class="aspect-square w-[86%] max-w-[150px]" viewBox="0 0 100 100" role="img" :aria-label="digital">
      <circle cx="50" cy="50" r="48" fill="rgba(255,255,255,0.06)" stroke="rgba(255,255,255,0.22)" stroke-width="1" />

      <g>
        <line
          v-for="tick in ticks"
          :key="tick"
          x1="50"
          :y1="tick % 5 === 0 ? 5 : 7"
          x2="50"
          y2="10"
          :stroke="tick % 5 === 0 ? 'rgba(255,255,255,0.62)' : 'rgba(255,255,255,0.2)'"
          :stroke-width="tick % 5 === 0 ? 1.6 : 0.8"
          :transform="`rotate(${tick * 6} 50 50)`"
        />
      </g>

      <line x1="50" y1="50" x2="50" y2="27" stroke="#ffffff" stroke-width="2.4" stroke-linecap="round" :transform="`rotate(${hourAngle} 50 50)`" />
      <line x1="50" y1="50" x2="50" y2="18" stroke="#ffffff" stroke-width="1.6" stroke-linecap="round" :transform="`rotate(${minuteAngle} 50 50)`" />
      <line x1="50" y1="56" x2="50" y2="15" stroke="#e6793f" stroke-width="0.9" stroke-linecap="round" :transform="`rotate(${secondAngle} 50 50)`" />
      <circle cx="50" cy="50" r="2" fill="#ffffff" />
    </svg>

    <div class="flex items-baseline gap-1.5">
      <span class="text-[13px] font-medium tabular-nums text-white/85">{{ digital }}</span>
      <span v-if="tzLabel" class="text-[10px] uppercase tracking-wide text-white/30">{{ tzLabel }}</span>
    </div>
    <span class="text-[10px] text-white/35">{{ dateText }}</span>
  </div>
</template>
