<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, useId } from 'vue'
import type { ClockWidgetConfig } from '@/types/desktop'
import { supportedTimeZone, timeZoneLabel } from '../utils/timezones'

/** Analog clock using the selected IANA time zone. */

const props = defineProps<{
  size: 'small' | 'medium' | 'large' | 'tall' | 'xlarge'
  config?: ClockWidgetConfig
  language: string
}>()

const faceId = 'clock-face-' + useId()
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

const timeZone = computed(() => supportedTimeZone(props.config?.timezone))
const chinese = computed(() => props.language.startsWith('zh'))
const clockFormatter = computed(() => new Intl.DateTimeFormat('en-GB', {
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
  timeZone: timeZone.value,
}))
const dateFormatter = computed(() => new Intl.DateTimeFormat(chinese.value ? 'zh-CN' : 'en-US', {
  month: 'long',
  day: 'numeric',
  weekday: 'short',
  timeZone: timeZone.value,
}))

const parts = computed(() => {
  const [hour = '0', minute = '0', second = '0'] = clockFormatter.value.format(now.value).split(':')
  return { hour: Number(hour), minute: Number(minute), second: Number(second) }
})

const digital = computed(() => {
  const { hour, minute } = parts.value
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`
})

const secondsText = computed(() => String(parts.value.second).padStart(2, '0'))

const dateParts = computed(() => dateFormatter.value.formatToParts(now.value))
const day = computed(() => dateParts.value.find(part => part.type === 'day')?.value ?? '')
const weekday = computed(() => dateParts.value.find(part => part.type === 'weekday')?.value ?? '')
const tzLabel = computed(() => timeZone.value ? timeZoneLabel(timeZone.value, chinese.value) : '')

/** Hand angles: 30° per hour, 6° per minute/second. */
const hourAngle = computed(() => ((parts.value.hour % 12) + parts.value.minute / 60) * 30)
const minuteAngle = computed(() => (parts.value.minute + parts.value.second / 60) * 6)
const secondAngle = computed(() => parts.value.second * 6)

const ticks = Array.from({ length: 60 }, (_, index) => index)
const hours = Array.from({ length: 12 }, (_, index) => {
  const value = index + 1
  const angle = (value * 30 - 90) * Math.PI / 180
  return { value, x: 50 + Math.cos(angle) * 35, y: 50 + Math.sin(angle) * 35 }
})
</script>

<template>
  <div
    class="flex h-full w-full items-center justify-center gap-3 overflow-hidden p-2"
    :class="size === 'small' ? '' : 'flex-col'"
  >
    <svg
      :class="size === 'small' ? 'h-14 w-14 shrink-0' : 'aspect-square w-full max-w-[155px]'"
      viewBox="0 0 100 100"
      role="img"
      :aria-label="digital"
    >
      <defs>
        <radialGradient :id="faceId" cx="40%" cy="35%">
          <stop offset="0%" stop-color="#f8f8f8" />
          <stop offset="100%" stop-color="#e8e8e8" />
        </radialGradient>
      </defs>
      <circle cx="50" cy="50" r="49" :fill="size === 'small' ? 'rgba(255,255,255,0.08)' : 'url(#' + faceId + ')'" :stroke="size === 'small' ? 'rgba(255,255,255,0.25)' : 'rgba(0,0,0,0.15)'" />
      <g>
        <line
          v-for="tick in ticks"
          :key="tick"
          x1="50"
          y1="3"
          x2="50"
          :y2="tick % 5 === 0 ? 8 : 5.5"
          :stroke="size === 'small' ? 'rgba(255,255,255,0.6)' : tick % 5 === 0 ? '#555' : '#aaa'"
          :stroke-width="tick % 5 === 0 ? 1.3 : 0.6"
          :transform="'rotate(' + tick * 6 + ' 50 50)'"
        />
      </g>
      <g v-if="size !== 'small'">
        <text
          v-for="hour in hours"
          :key="hour.value"
          :x="hour.x"
          :y="hour.y"
          text-anchor="middle"
          dominant-baseline="central"
          fill="#3a3a3a"
          font-size="9"
          font-weight="600"
        >{{ hour.value }}</text>
        <rect x="35" y="27" width="30" height="9" rx="2" fill="white" stroke="#ddd" stroke-width="0.5" />
        <text x="50" y="33" text-anchor="middle" fill="#555" font-size="6.5">{{ digital }}</text>
        <text x="50" y="65" text-anchor="middle" fill="#2563eb" font-size="6">{{ day }} {{ weekday }}</text>
        <text v-if="tzLabel" x="50" y="72" text-anchor="middle" fill="#777" font-size="5">{{ tzLabel }}</text>
      </g>
      <line x1="50" y1="50" x2="50" y2="26" :stroke="size === 'small' ? '#fff' : '#1a1a1a'" stroke-width="2.3" stroke-linecap="round" :transform="'rotate(' + hourAngle + ' 50 50)'" />
      <line x1="50" y1="50" x2="50" y2="16" :stroke="size === 'small' ? '#fff' : '#1a1a1a'" stroke-width="1.6" stroke-linecap="round" :transform="'rotate(' + minuteAngle + ' 50 50)'" />
      <line x1="50" y1="57" x2="50" y2="9" :stroke="size === 'small' ? '#ef4444' : '#2563eb'" stroke-width="0.7" :transform="'rotate(' + secondAngle + ' 50 50)'" />
      <circle cx="50" cy="50" r="2" fill="white" :stroke="size === 'small' ? '#ef4444' : '#2563eb'" stroke-width="1.3" />
    </svg>
    <div v-if="size === 'small'" class="min-w-0">
      <p class="text-[22px] font-light leading-none tabular-nums text-white">{{ digital }}</p>
      <p class="mt-1 truncate text-[10px] text-white/65">
        {{ parts.hour < 12 ? (chinese ? '上午' : 'AM') : (chinese ? '下午' : 'PM') }} · {{ weekday }}{{ tzLabel ? ' · ' + tzLabel : '' }}
      </p>
    </div>
  </div>
</template>
