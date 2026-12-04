<script setup lang="ts">
import { computed, shallowRef, inject, onMounted, onUnmounted } from 'vue'
import { BOOT_RESULT_KEY } from '@/contracts/boot'
import { ApiError } from '@/core/api'
import { useWidgetRefreshToast } from '../runtime/useWidgetRefreshToast'
import type { WidgetConfig } from '@/domain/widget'
import type { WidgetSize } from '@/domain/desktop'
import { loadWeather } from './loadWeather'
import { useRemoteData } from '@/shared/composables/useRemoteData'
import type { WeatherPayload } from '@/core/api/types'
import { isRecentWeather, readWeatherCache, saveWeatherCache } from './weatherCache'
import { UiIcon, WeatherIcon, weatherIcon } from '@/shared/icons'

/**
 * 天气组件。
 *
 * 字号、间距与颜色来自参考实现 `WeatherWidget.tsx`：`small` 为 26px 图标加三行信息，
 * `medium` 为 36px 温度加带分隔线的数据条。
 */

const REFRESH_MS = 30 * 60 * 1000

const props = defineProps<{
  size: WidgetSize
  config?: WidgetConfig<'weather'>
  language: string
  previewData?: WeatherPayload
  t: (key: string, params?: Record<string, string | number>) => string
}>()

const unit = computed<'C' | 'F'>(() => (props.config?.unit === 'F' ? 'F' : 'C'))
const city = computed(() => props.config?.city?.trim() ?? '')
const language = computed(() => props.language === 'zh' ? 'zh' : 'en')
const queryKey = computed(() => JSON.stringify([city.value, language.value, unit.value]))
const boot = inject(BOOT_RESULT_KEY, undefined)
const scope = computed(() => boot?.scopeStorage.value ?? null)
let lastReading: { key: string; storage: typeof scope.value; data: WeatherPayload } | undefined

const { state, refresh } = props.previewData
  ? { state: shallowRef({ status: 'ready' as const, data: props.previewData }), refresh: () => {} }
  : useRemoteData(
  async (signal) => {
    const key = queryKey.value
    const storage = scope.value
    const cached = storage ? readWeatherCache(storage, key, unit.value) : undefined
    try {
      const reading = await loadWeather(city.value, language.value, unit.value, signal)
      if (!signal.aborted) {
        lastReading = { key, storage, data: reading }
        if (storage) void saveWeatherCache(storage, key, reading)
      }
      return reading
    } catch (error) {
      if (signal.aborted) throw error
      if (error instanceof ApiError && error.code === 'weather_city_not_found') {
        throw new Error(props.t('widget.weather.cityNotFound'))
      }
      if (lastReading?.key === key && lastReading.storage === storage && isRecentWeather(lastReading.data)) {
        return { ...lastReading.data, stale: true }
      }
      const reading = await cached
      if (reading && !signal.aborted) {
        lastReading = { key, storage, data: reading }
        return reading
      }
      throw new Error(props.t('widget.weather.unavailable'))
    }
  },
  () => [queryKey.value, scope.value],
)

const retry = useWidgetRefreshToast(() => state.value, refresh, (message) =>
  `${props.t('widget.weather')} · ${message}`,
)

let timer: ReturnType<typeof setInterval>
onMounted(() => {
  if (props.previewData) return
  window.addEventListener('online', refresh)
  timer = setInterval(refresh, REFRESH_MS)
})
onUnmounted(() => {
  if (props.previewData) return
  window.removeEventListener('online', refresh)
  clearInterval(timer)
})

const data = computed(() => {
  if (state.value.status === 'ready') return state.value.data
  if (state.value.status === 'loading' && lastReading?.key === queryKey.value && lastReading.storage === scope.value &&
    isRecentWeather(lastReading.data)) return lastReading.data
  return null
})
const degrees = computed(() => data.value ? `${Math.round(data.value.temperature)}°${data.value.unit}` : '')
const range = computed(() => {
  const { low, high } = data.value ?? {}
  return low === undefined || high === undefined ? '' : `${Math.round(low)}~${Math.round(high)}°`
})
</script>

<template>
  <div v-if="data" class="flex h-full w-full select-none flex-col justify-center overflow-hidden">
    <!-- small（1×2）：图标 + 温度，下一行为城市 / 天气 / 温度范围 -->
    <div v-if="size === 'small'" class="flex h-full w-full items-center justify-center gap-3 px-4">
      <div class="flex shrink-0 items-center gap-1">
        <WeatherIcon :name="weatherIcon(data.icon, data.condition)" :size="26" />
        <span class="text-[26px] font-[200] leading-none text-white">{{ degrees }}</span>
      </div>
      <div class="flex min-w-0 flex-col justify-center gap-[1px]">
        <span class="truncate text-[13px] font-semibold leading-snug text-white/85">{{ data.city }}</span>
        <span class="truncate text-[12px] leading-snug text-white/50">{{ data.condition }}</span>
        <span class="text-[11px] leading-snug text-white/35">{{ range }}</span>
      </div>
    </div>

    <div v-else-if="size === 'large'" class="grid h-full grid-cols-[1fr_0.95fr] items-center gap-3 px-4 text-white sm:px-5" data-weather-wide>
      <div class="min-w-0">
        <p class="truncate text-[12px] font-semibold text-white/90" :title="data.city">{{ data.city }}</p>
        <div class="my-1 flex items-center gap-2">
          <WeatherIcon :name="weatherIcon(data.icon, data.condition)" :size="34" />
          <span class="whitespace-nowrap text-[32px] leading-none font-light tabular-nums sm:text-[42px]">{{ degrees }}</span>
        </div>
        <p class="truncate text-[12px] text-white/85" :title="data.condition">{{ data.condition }}</p>
      </div>
      <dl class="flex min-w-0 flex-col gap-1.5 border-l border-transparent pl-3 text-[11px] tabular-nums sm:gap-2 sm:pl-4">
        <div v-if="data.feelsLike !== undefined" class="flex flex-wrap items-baseline justify-between gap-x-1">
          <dt class="flex items-center gap-1 text-white/85"><UiIcon name="temperature" :size="12" />{{ t('widget.weather.feelsLike') }}</dt><dd>{{ Math.round(data.feelsLike) }}°</dd>
        </div>
        <div v-if="data.windSpeed !== undefined" class="flex flex-wrap items-baseline justify-between gap-x-1">
          <dt class="flex items-center gap-1 text-white/85"><UiIcon name="wind" :size="12" />{{ t('widget.weather.wind') }}</dt><dd>{{ Math.round(data.windSpeed) }} m/s</dd>
        </div>
        <div v-if="range" class="flex flex-wrap items-baseline justify-between gap-x-1">
          <dt class="flex items-center gap-1 text-white/85"><UiIcon name="temperature-range" :size="12" />{{ t('widget.weather.dayRange') }}</dt><dd class="whitespace-nowrap">{{ range }}</dd>
        </div>
        <div v-if="data.humidity !== undefined && data.feelsLike === undefined && data.windSpeed === undefined && !range" class="flex flex-wrap items-baseline justify-between gap-x-1">
          <dt class="flex items-center gap-1 text-white/85"><UiIcon name="droplet" :size="12" />{{ t('widget.weather.humidity') }}</dt><dd>{{ Math.round(data.humidity) }}%</dd>
        </div>
      </dl>
    </div>

    <!-- medium（2×2）：大号温度 + 带分隔线的数据条 -->
    <div v-else class="flex h-full w-full flex-col justify-center gap-3 overflow-hidden p-3.5">
      <div class="flex items-start justify-between">
        <div class="flex flex-col">
          <span class="text-[36px] font-[200] leading-none tracking-tight text-white">{{ degrees }}</span>
          <span class="mt-1 text-xs text-white/60">{{ data.condition }}</span>
          <span class="mt-0.5 truncate text-[11px] text-white/40">{{ data.city }}</span>
        </div>
        <WeatherIcon :name="weatherIcon(data.icon, data.condition)" :size="40" />
      </div>

      <!-- 底部：三项目关键数据排成一行（参考 WeatherWidget.tsx） -->
      <dl class="flex items-center justify-between gap-1 border-t border-transparent pt-2 tabular-nums">
        <div v-if="data.feelsLike !== undefined" class="flex flex-1 flex-col items-center">
          <dt class="flex items-center gap-0.5 whitespace-nowrap text-[9px] uppercase tracking-wider text-white/70"><UiIcon name="temperature" :size="10" />{{ t('widget.weather.feelsLike') }}</dt>
          <dd class="text-sm font-light text-white/80">{{ Math.round(data.feelsLike) }}°</dd>
        </div>
        <div v-if="data.humidity !== undefined" class="w-px h-5 bg-white/[0.08]" />
        <div v-if="data.humidity !== undefined" class="flex flex-1 flex-col items-center">
          <dt class="flex items-center gap-0.5 whitespace-nowrap text-[9px] uppercase tracking-wider text-white/70"><UiIcon name="droplet" :size="10" />{{ t('widget.weather.humidity') }}</dt>
          <dd class="text-sm font-light text-white/80">{{ Math.round(data.humidity) }}%</dd>
        </div>
        <div v-if="range" class="w-px h-5 bg-white/[0.08]" />
        <div v-if="range" class="flex flex-1 flex-col items-center">
          <dt class="flex items-center gap-0.5 whitespace-nowrap text-[9px] uppercase tracking-wider text-white/70"><UiIcon name="temperature-range" :size="10" />{{ t('widget.weather.range') }}</dt>
          <dd class="text-sm font-light text-white/80">{{ range }}</dd>
        </div>
      </dl>
    </div>
  </div>

  <div v-else-if="state.status === 'loading'" class="flex h-full w-full items-center justify-center" :aria-label="t('common.loading')">
    <span class="h-6 w-6 animate-spin rounded-full border-2 border-transparent border-t-[var(--accent)]" />
  </div>

  <div v-else-if="state.status === 'error'" class="flex h-full w-full flex-col items-center justify-center gap-1 text-center text-white/50">
    <UiIcon name="cloud-off" :size="24" class="text-white/40" />
    <span class="line-clamp-2 px-2 text-[11px] text-white/80">{{ state.message }}</span>
    <button type="button" class="text-[11px] text-[var(--accent)]/70 transition-colors hover:text-[var(--accent)]" @click.stop="retry">{{ t('common.retry') }}</button>
  </div>
  <div v-else class="grid h-full place-items-center px-3 text-center text-xs text-white/80" role="status">
    {{ t('widget.weather.noReading') }}
  </div>
</template>
