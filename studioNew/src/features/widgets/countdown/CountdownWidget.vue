<script setup lang="ts">
import type { WidgetCardProps } from '../contract'
import { previewDate } from '../runtime/previewDate'
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { UiIcon } from '@/shared/icons'

/**
 * 倒计时。
 *
 * `small` 沿用参考实现的横条（42px 天数、事件名、hh:mm:ss）；`medium` 为 52px 天数
 * 叠在 h/m/s 列之上并带状态标签。目标时间已过时显示“已结束”，而不是负倒计时。
 */

const props = defineProps<WidgetCardProps>()
const config = computed(() => props.item.widgetConfig?.widgetType === 'countdown' ? props.item.widgetConfig : undefined)

const now = ref(props.preview ? previewDate() : Date.now())
const fallbackTarget = new Date(now.value + 30 * 24 * 60 * 60 * 1000).toISOString()
const target = computed(() => (!props.preview && config.value?.targetDate) || fallbackTarget)
const eventName = computed(() => props.preview ? props.t('widget.gallery.sampleEvent') : config.value?.eventName || props.t('widget.countdown.unnamed'))

let timer: ReturnType<typeof setInterval> | null = null

onMounted(() => {
  if (props.preview) return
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

const units = computed(() => [
  { value: timeLeft.value.hours, label: props.t('widget.countdown.hours') },
  { value: timeLeft.value.minutes, label: props.t('widget.countdown.minutes') },
  { value: timeLeft.value.seconds, label: props.t('widget.countdown.seconds') },
])
</script>

<template>
  <div v-if="size === 'small'" class="flex h-full w-full select-none items-center justify-center gap-3 px-5">
    <div class="flex shrink-0 items-baseline gap-1">
      <span class="text-[42px] font-[200] leading-none tabular-nums text-[var(--text)]">{{ timeLeft.days }}</span>
      <span class="text-[13px] text-[var(--text-muted)]">{{ t('widget.countdown.days') }}</span>
    </div>
    <div class="flex min-w-0 flex-col justify-center gap-[1px]">
      <span class="truncate text-[13px] font-semibold leading-snug text-[var(--text)]">{{ eventName }}</span>
      <span
        class="truncate text-[12px] font-semibold leading-snug"
        :class="timeLeft.isPast ? 'text-[var(--text-muted)]' : 'text-[var(--studio-warning)]'"
      >
        {{ timeLeft.isPast ? t('widget.countdown.passed') : t('widget.countdown.toGo') }}
      </span>
      <span class="text-[11px] leading-snug tabular-nums text-[var(--text-muted)]">{{ clockText }}</span>
    </div>
  </div>

  <div v-else class="flex h-full w-full select-none flex-col items-center justify-center gap-1.5 px-3 py-3">
    <span class="max-w-full truncate text-sm font-semibold text-[var(--text)]">{{ eventName }}</span>

    <div class="flex items-baseline gap-1">
      <span class="text-[52px] font-[200] leading-none tracking-tight tabular-nums text-[var(--text)]">{{ timeLeft.days }}</span>
      <span class="text-base text-[var(--text-muted)]">{{ t('widget.countdown.daysLong') }}</span>
    </div>

    <div class="mt-1 flex gap-4">
      <div v-for="unit in units" :key="unit.label" class="flex flex-col items-center">
        <span class="text-xl font-light text-[var(--text-secondary)]">{{ String(unit.value).padStart(2, '0') }}</span>
        <span class="text-[10px] text-[var(--text-muted)]">{{ unit.label }}</span>
      </div>
    </div>

    <div class="mt-1 flex items-center gap-1 rounded-full bg-[var(--studio-hover)] px-3 py-1 text-xs text-[var(--text-muted)]">
      <UiIcon :name="timeLeft.isPast ? 'flag' : 'hourglass'" :size="12" />
      <span>{{ timeLeft.isPast ? t('widget.countdown.passed') : t('widget.countdown.toGo') }}</span>
    </div>
  </div>
</template>
