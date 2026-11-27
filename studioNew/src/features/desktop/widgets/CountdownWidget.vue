<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import type { CountdownWidgetConfig } from '@/types/desktop'

/**
 * Countdown.
 *
 * `small` is the original's horizontal bar (big day number on the left, event and hh:mm:ss on the
 * right); `medium` stacks the numbers. A past target still renders — it flips the label to "passed"
 * instead of showing a negative countdown, which is what the original did.
 */

const props = defineProps<{
  size: 'small' | 'medium' | 'large' | 'tall' | 'xlarge'
  config?: CountdownWidgetConfig
  t: (key: string, params?: Record<string, string | number>) => string
}>()

const fallbackTarget = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString()
const target = computed(() => props.config?.targetDate || fallbackTarget)
const eventName = computed(() => props.config?.eventName || props.t('widget.countdown.unnamed'))

const now = ref(Date.now())
let timer: ReturnType<typeof setInterval> | null = null

onMounted(() => {
  timer = setInterval(() => {
    now.value = Date.now()
  }, 1000)
})

onBeforeUnmount(() => {
  if (timer !== null) clearInterval(timer)
})

const timeLeft = computed(() => {
  const targetMs = new Date(target.value).getTime()
  const diff = targetMs - now.value
  const isPast = diff < 0
  const abs = Math.abs(Number.isNaN(diff) ? 0 : diff)

  return {
    isPast,
    days: Math.floor(abs / 86_400_000),
    hours: Math.floor((abs % 86_400_000) / 3_600_000),
    minutes: Math.floor((abs % 3_600_000) / 60_000),
    seconds: Math.floor((abs % 60_000) / 1000),
  }
})

const clockText = computed(() => {
  const { hours, minutes, seconds } = timeLeft.value
  return [hours, minutes, seconds].map((part) => String(part).padStart(2, '0')).join(':')
})
</script>

<template>
  <div v-if="size === 'small'" class="flex h-full w-full select-none items-center justify-center gap-3 px-4">
    <div class="flex shrink-0 items-baseline gap-1">
      <span class="text-[38px] font-extralight leading-none tabular-nums text-white">{{ timeLeft.days }}</span>
      <span class="text-[12px] text-white/40">{{ t('widget.countdown.days') }}</span>
    </div>
    <div class="flex min-w-0 flex-col justify-center">
      <span class="truncate text-[12px] font-semibold leading-snug text-white/85">{{ eventName }}</span>
      <span class="truncate text-[11px] font-semibold leading-snug" :class="timeLeft.isPast ? 'text-white/40' : 'text-[#e6793f]'">
        {{ timeLeft.isPast ? t('widget.countdown.passed') : t('widget.countdown.toGo') }}
      </span>
      <span class="text-[10px] leading-snug tabular-nums text-white/35">{{ clockText }}</span>
    </div>
  </div>

  <div v-else class="flex h-full w-full flex-col items-center justify-center gap-2 px-4">
    <span class="max-w-full truncate text-[13px] font-semibold text-white/85">{{ eventName }}</span>

    <div class="flex items-baseline gap-1">
      <span class="text-[46px] font-extralight leading-none tabular-nums text-white">{{ timeLeft.days }}</span>
      <span class="text-[13px] text-white/40">{{ t('widget.countdown.days') }}</span>
    </div>

    <div class="flex items-center gap-1.5 text-[11px] tabular-nums text-white/40">
      <span>{{ String(timeLeft.hours).padStart(2, '0') }}</span>
      <span class="text-white/20">:</span>
      <span>{{ String(timeLeft.minutes).padStart(2, '0') }}</span>
      <span class="text-white/20">:</span>
      <span>{{ String(timeLeft.seconds).padStart(2, '0') }}</span>
    </div>

    <span class="text-[10px] uppercase tracking-[0.1em]" :class="timeLeft.isPast ? 'text-white/30' : 'text-[#e6793f]'">
      {{ timeLeft.isPast ? t('widget.countdown.passed') : t('widget.countdown.toGo') }}
    </span>
  </div>
</template>
