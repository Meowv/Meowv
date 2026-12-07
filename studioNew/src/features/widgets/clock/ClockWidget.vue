<script setup lang="ts">
import type { WidgetCardProps } from '../contract'
import { previewDate } from '../runtime/previewDate'
import { intlLocale } from '@/i18n'
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { supportedTimeZone, systemTimeZone } from '@/shared/time/timeZones'

/**
 * iOS/macOS 风格时钟。
 *
 * 几何、配色与字号转录自参考实现 `ClockWidget.tsx`：`small` 为 56px 半透明表盘加数字列，
 * `medium` 为 155px 白色 macOS 表盘。
 */

const props = defineProps<WidgetCardProps>()
const config = computed(() => props.item.widgetConfig?.widgetType === 'clock' ? props.item.widgetConfig : undefined)

const now = ref(props.preview ? new Date(previewDate()) : new Date())
let timer: ReturnType<typeof setInterval> | null = null

onMounted(() => {
  if (props.preview) return
  timer = setInterval(() => {
    now.value = new Date()
  }, 1000)
})

onBeforeUnmount(() => {
  if (timer !== null) clearInterval(timer)
})

const locale = computed(() => intlLocale(props.language))
/** 组件自己配置的时区优先，其次用设置页的全局时区，都没有就跟随浏览器。 */
const explicitZone = computed(() => supportedTimeZone(config.value?.timezone))
const timeZone = computed(() => explicitZone.value ?? props.timeZone ?? '')

const formatter = computed(() => new Intl.DateTimeFormat(locale.value, {
  numberingSystem: 'latn',
  hour: 'numeric',
  minute: 'numeric',
  second: 'numeric',
  weekday: 'short',
  day: 'numeric',
  hour12: false,
  ...(timeZone.value ? { timeZone: timeZone.value } : {}),
}))

const parts = computed(() => {
  const list = formatter.value.formatToParts(now.value)
  const get = (type: Intl.DateTimeFormatPartTypes): string => list.find((part) => part.type === type)?.value ?? ''
  return {
    // `hour12: false` 在午夜会给出 24；表盘和数字都需要 0。
    hours: Number(get('hour')) % 24,
    minutes: Number(get('minute')),
    seconds: Number(get('second')),
    dayNum: Number(get('day')),
    weekday: get('weekday'),
  }
})

const dayOfWeekShort = computed(() => parts.value.weekday)
const digital = computed(() => `${String(parts.value.hours).padStart(2, '0')}:${String(parts.value.minutes).padStart(2, '0')}`)
const periodFormatter = computed(() => new Intl.DateTimeFormat(locale.value, {
  hour: 'numeric', hour12: true, timeZone: timeZone.value || undefined,
}))
const period = computed(() => periodFormatter.value.formatToParts(now.value).find(part => part.type === 'dayPeriod')?.value ?? '')
const timezoneLabel = computed(() => {
  const zone = timeZone.value
  if (!zone) return ''
  // 跟随系统时不必在表盘上重复系统时区。
  if (!explicitZone.value && zone === systemTimeZone()) return ''
  if (zone === 'UTC') return 'UTC'
  return (zone.includes('/') ? zone.split('/').pop()! : zone).replaceAll('_', ' ')
})

const secondDeg = computed(() => parts.value.seconds * 6)
const minuteDeg = computed(() => parts.value.minutes * 6 + parts.value.seconds * 0.1)
const hourDeg = computed(() => (parts.value.hours % 12) * 30 + parts.value.minutes * 0.5)

/** 小表盘：56px、12 个刻度、无数字。 */
const SMALL_DIAMETER = 56
const smallR = SMALL_DIAMETER / 2
const smallTicks = Array.from({ length: 12 }, (_, index) => index)

/** 大表盘：155px、60 个刻度，白色盘面上标 1-12。 */
const LARGE_DIAMETER = 155
const largeR = LARGE_DIAMETER / 2
const largeTicks = Array.from({ length: 60 }, (_, index) => ({ angle: index * 6, isHourMark: index % 5 === 0 }))
const numbers = Array.from({ length: 12 }, (_, index) => {
  const value = index === 0 ? 12 : index
  const angle = (index * 30 - 90) * (Math.PI / 180)
  const radius = largeR - 18
  return { value, x: largeR + radius * Math.cos(angle), y: largeR + radius * Math.sin(angle) }
})
</script>

<template>
  <!-- small（1×2）：半透明表盘 + 数字列 -->
  <div v-if="size === 'small'" class="flex h-full w-full select-none items-center justify-center gap-3 overflow-hidden">
    <div
      class="relative shrink-0 rounded-full"
      :style="{
        width: `${SMALL_DIAMETER}px`,
        height: `${SMALL_DIAMETER}px`,
        background: 'radial-gradient(circle, var(--studio-control), var(--studio-hover))',
      }"
    >
      <div
        v-for="tick in smallTicks"
        :key="tick"
        class="absolute"
        :style="{
          width: `${tick % 3 === 0 ? 1.5 : 1}px`,
          height: '4px',
          background: tick % 3 === 0 ? 'var(--text-secondary)' : 'var(--studio-range-track)',
          top: '3px',
          left: `${smallR - 0.5}px`,
          transformOrigin: `50% ${smallR - 3}px`,
          transform: `rotate(${tick * 30}deg)`,
        }"
      />
      <div
        class="absolute rounded-full"
        :style="{
          width: '2px',
          height: `${smallR * 0.5}px`,
          background: 'var(--text)',
          top: `${smallR - smallR * 0.5}px`,
          left: `${smallR - 1}px`,
          transformOrigin: '50% 100%',
          transform: `rotate(${hourDeg}deg)`,
        }"
      />
      <div
        class="absolute rounded-full"
        :style="{
          width: '1.5px',
          height: `${smallR * 0.7}px`,
          background: 'var(--text-secondary)',
          top: `${smallR - smallR * 0.7}px`,
          left: `${smallR - 0.75}px`,
          transformOrigin: '50% 100%',
          transform: `rotate(${minuteDeg}deg)`,
        }"
      />
      <div
        class="absolute"
        :style="{
          width: '0.8px',
          height: `${smallR * 0.75}px`,
          background: 'var(--studio-danger)',
          top: `${smallR - smallR * 0.75}px`,
          left: `${smallR - 0.4}px`,
          transformOrigin: '50% 100%',
          transform: `rotate(${secondDeg}deg)`,
          borderRadius: '0.5px',
        }"
      />
      <div
        class="absolute rounded-full"
        :style="{ width: '4px', height: '4px', background: 'var(--studio-danger)', top: `${smallR - 2}px`, left: `${smallR - 2}px` }"
      />
    </div>

    <div class="flex min-w-0 flex-col justify-center" :style="{ gap: '3px' }">
      <span class="text-[22px] font-light leading-none tracking-tight text-[var(--text)] tabular-nums">{{ digital }}</span>
      <span class="text-[11px] leading-none text-[var(--text-muted)]">
        {{ period }} · {{ dayOfWeekShort }}{{ timezoneLabel ? ` · ${timezoneLabel}` : '' }}
      </span>
    </div>
  </div>

  <!-- medium（2×2）：macOS 白色表盘 -->
  <div v-else class="flex h-full w-full select-none items-center justify-center overflow-hidden p-2">
    <div
      class="relative shrink-0 rounded-full"
      :style="{
        width: `${LARGE_DIAMETER}px`,
        height: `${LARGE_DIAMETER}px`,
        background: 'radial-gradient(circle at 40% 35%, var(--studio-widget-top), var(--studio-widget-bottom))',
        boxShadow: 'inset 0 1px 3px rgba(0,0,0,0.08), 0 2px 8px rgba(0,0,0,0.3)',
      }"
    >
      <div
        v-for="(tick, index) in largeTicks"
        :key="index"
        class="absolute"
        :style="{
          width: `${tick.isHourMark ? 2 : 1}px`,
          height: `${tick.isHourMark ? 8 : 4}px`,
          background: tick.isHourMark ? 'var(--text-secondary)' : 'var(--studio-range-track)',
          top: '4px',
          left: `${largeR - (tick.isHourMark ? 1 : 0.5)}px`,
          transformOrigin: `50% ${largeR - 4}px`,
          transform: `rotate(${tick.angle}deg)`,
        }"
      />

      <span
        v-for="item in numbers"
        :key="item.value"
        class="absolute"
        :style="{
          fontSize: '14px',
          fontWeight: 600,
          color: 'var(--text)',
          transform: 'translate(-50%, -50%)',
          left: `${item.x}px`,
          top: `${item.y}px`,
          fontFamily: '-apple-system, BlinkMacSystemFont, \'SF Pro Text\', \'Helvetica Neue\', sans-serif',
        }"
      >{{ item.value }}</span>

      <div
        class="absolute"
        :style="{ top: `${largeR * 0.62}px`, left: '50%', transform: 'translate(-50%, -50%)' }"
      >
        <span
          :style="{
            fontSize: '11px',
            fontWeight: 500,
            color: 'var(--text-secondary)',
            letterSpacing: '0.5px',
            fontFamily: '-apple-system, BlinkMacSystemFont, \'SF Pro Text\', \'Helvetica Neue\', monospace',
            background: 'var(--studio-control)',
            padding: '1px 4px',
            borderRadius: '3px',
            border: '0.5px solid rgba(0,0,0,0.08)',
          }"
        >{{ digital }}</span>
      </div>

      <div
        class="absolute flex flex-col items-center"
        :style="{ bottom: `${timezoneLabel ? largeR - 32 : largeR - 24}px`, left: '50%', transform: 'translateX(-50%)' }"
      >
        <div class="flex items-center gap-1">
          <span :style="{ fontSize: '9.5px', fontWeight: 600, color: 'var(--studio-accent)', fontFamily: '-apple-system, BlinkMacSystemFont, \'SF Pro Text\', sans-serif' }">
            {{ parts.dayNum }}
          </span>
          <span :style="{ fontSize: '9px', fontWeight: 500, color: 'var(--text-muted)', fontFamily: '-apple-system, BlinkMacSystemFont, \'SF Pro Text\', sans-serif' }">
            {{ dayOfWeekShort }}
          </span>
        </div>
        <span
          v-if="timezoneLabel"
          :style="{
            fontSize: '9px',
            fontWeight: 500,
            color: 'var(--studio-range-track)',
            fontFamily: '-apple-system, BlinkMacSystemFont, \'SF Pro Text\', sans-serif',
            marginTop: '1px',
            whiteSpace: 'nowrap',
          }"
        >{{ timezoneLabel }}</span>
      </div>

      <div
        class="absolute"
        :style="{
          width: '3.5px',
          height: `${largeR * 0.48}px`,
          background: 'var(--text)',
          top: `${largeR - largeR * 0.48}px`,
          left: `${largeR - 1.75}px`,
          transformOrigin: '50% 100%',
          transform: `rotate(${hourDeg}deg)`,
          borderRadius: '2px',
        }"
      />
      <div
        class="absolute"
        :style="{
          width: '2.5px',
          height: `${largeR * 0.68}px`,
          background: 'var(--text)',
          top: `${largeR - largeR * 0.68}px`,
          left: `${largeR - 1.25}px`,
          transformOrigin: '50% 100%',
          transform: `rotate(${minuteDeg}deg)`,
          borderRadius: '2px',
        }"
      />
      <div
        class="absolute"
        :style="{
          width: '1px',
          height: `${largeR * 0.82}px`,
          background: 'var(--studio-accent)',
          top: `${largeR - largeR * 0.82 + largeR * 0.15}px`,
          left: `${largeR - 0.5}px`,
          transformOrigin: `50% ${largeR * 0.82 - largeR * 0.15}px`,
          transform: `rotate(${secondDeg}deg)`,
          borderRadius: '0.5px',
        }"
      />
      <div
        class="absolute rounded-full"
        :style="{
          width: '4px',
          height: '4px',
          background: 'var(--studio-accent)',
          top: `${largeR + largeR * 0.15 - 2}px`,
          left: `${largeR - 2}px`,
          transformOrigin: `2px ${-largeR * 0.15 + 2}px`,
          transform: `rotate(${secondDeg}deg)`,
        }"
      />
      <div
        class="absolute rounded-full"
        :style="{
          width: '8px',
          height: '8px',
          background: 'var(--bg)',
          border: '2px solid var(--studio-accent)',
          top: `${largeR - 4}px`,
          left: `${largeR - 4}px`,
          zIndex: 10,
        }"
      />
    </div>
  </div>
</template>
