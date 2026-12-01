<script setup lang="ts">
import { computed, inject, onMounted, onUnmounted } from 'vue'
import { BOOT_RESULT_KEY } from '@/app/keys'
import { ApiError } from '@/core/api'
import type { WeatherWidgetConfig } from '@/types/desktop'
import { loadWeather, useRemoteData, type WeatherPayload } from '@/features/providers'
import { isRecentWeather, readWeatherCache, saveWeatherCache } from '@/features/providers/weatherCache'

/**
 * Weather widget.
 *
 * Type scale, spacing and colour come from the reference `WeatherWidget.tsx`: a 26px glyph plus a
 * three-line column for `small`, and a 36px temperature with a divided stat strip for `medium`.
 */

const REFRESH_MS = 30 * 60 * 1000

const props = defineProps<{
  size: 'small' | 'medium' | 'large' | 'tall' | 'xlarge'
  config?: WeatherWidgetConfig
  language: string
  t: (key: string, params?: Record<string, string | number>) => string
}>()

const unit = computed<'C' | 'F'>(() => (props.config?.unit === 'F' ? 'F' : 'C'))
const city = computed(() => props.config?.city?.trim() ?? '')
const language = computed(() => props.language === 'zh' ? 'zh' : 'en')
const queryKey = computed(() => JSON.stringify([city.value, language.value, unit.value]))
const boot = inject(BOOT_RESULT_KEY)
const scope = computed(() => boot?.scopeStorage.value ?? null)
let lastReading: { key: string; storage: typeof scope.value; data: WeatherPayload } | undefined

const { state, refresh } = useRemoteData(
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

let timer: ReturnType<typeof setInterval>
onMounted(() => {
  window.addEventListener('online', refresh)
  timer = setInterval(refresh, REFRESH_MS)
})
onUnmounted(() => {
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
  return low === undefined || high === undefined ? '' : `${Math.round(low)}°–${Math.round(high)}°`
})
const updatedTime = computed(() => data.value
  ? new Intl.DateTimeFormat(language.value === 'zh' ? 'zh-CN' : 'en', {
      hour: 'numeric', minute: '2-digit', month: 'short', day: 'numeric',
    }).format(data.value.updatedAt)
  : '')
</script>

<template>
  <div v-if="data" class="flex h-full w-full select-none flex-col justify-center overflow-hidden">
    <!-- small (1×2): glyph + temperature, then city / condition / range -->
    <div v-if="size === 'small'" class="flex h-full w-full items-center justify-center gap-3 px-4">
      <div class="flex shrink-0 items-center gap-1">
        <span aria-hidden="true" class="text-[26px] leading-none">{{ data.icon }}</span>
        <span class="text-[26px] font-[200] leading-none text-white">{{ degrees }}</span>
      </div>
      <div class="flex min-w-0 flex-col justify-center gap-[1px]">
        <span class="truncate text-[13px] font-semibold leading-snug text-white/85">{{ data.city }}</span>
        <span class="truncate text-[12px] leading-snug text-white/50">{{ data.condition }}</span>
        <span class="text-[11px] leading-snug text-white/35">{{ range }}</span>
      </div>
    </div>

    <!-- medium (2×2): large temperature + divided stat strip -->
    <div v-else class="flex h-full w-full flex-col justify-center gap-3 overflow-hidden p-3.5">
      <div class="flex items-start justify-between">
        <div class="flex flex-col">
          <span class="text-[36px] font-[200] leading-none tracking-tight text-white">{{ degrees }}</span>
          <span class="mt-1 text-xs text-white/60">{{ data.condition }}</span>
          <span class="mt-0.5 truncate text-[11px] text-white/40">{{ data.city }}</span>
        </div>
        <span aria-hidden="true" class="mt-[-2px] text-[40px] leading-none">{{ data.icon }}</span>
      </div>

      <div class="flex flex-col gap-1">
        <dl class="flex items-center justify-between gap-1 border-t border-white/[0.06] pt-2 tabular-nums">
          <div v-if="data.feelsLike !== undefined" class="flex flex-1 flex-col items-center">
            <dt class="text-[9px] uppercase tracking-wider text-white/30">{{ t('widget.weather.feelsLike') }}</dt>
            <dd class="text-sm font-light text-white/80">{{ Math.round(data.feelsLike) }}°</dd>
          </div>
          <div v-if="data.humidity !== undefined" class="w-px h-5 bg-white/[0.08]" />
          <div v-if="data.humidity !== undefined" class="flex flex-1 flex-col items-center">
            <dt class="text-[9px] uppercase tracking-wider text-white/30">{{ t('widget.weather.humidity') }}</dt>
            <dd class="text-sm font-light text-white/80">{{ Math.round(data.humidity) }}%</dd>
          </div>
          <div v-if="range" class="w-px h-5 bg-white/[0.08]" />
          <div v-if="range" class="flex flex-1 flex-col items-center">
            <dt class="text-[9px] uppercase tracking-wider text-white/30">{{ t('widget.weather.range') }}</dt>
            <dd class="text-sm font-light text-white/80">{{ range }}</dd>
          </div>
          <div v-if="data.windSpeed !== undefined" class="w-px h-5 bg-white/[0.08]" />
          <div v-if="data.windSpeed !== undefined" class="flex flex-1 flex-col items-center">
            <dt class="text-[9px] uppercase tracking-wider text-white/30">{{ t('widget.weather.wind') }}</dt>
            <dd class="whitespace-nowrap text-sm font-light text-white/80">{{ data.windSpeed }} m/s</dd>
          </div>
        </dl>

        <div class="flex min-w-0 items-center justify-end gap-1 text-[9px] leading-none text-white/30">
          <button
            v-if="data.stale"
            type="button"
            :title="t('widget.weather.updatedAt', { time: updatedTime })"
            :disabled="state.status === 'loading'"
            class="truncate underline disabled:no-underline"
            @click.stop="refresh"
          >{{ t('widget.weather.stale') }}</button>
          <time v-else :datetime="new Date(data.updatedAt).toISOString()" class="truncate">
            {{ t('widget.weather.updatedAt', { time: updatedTime }) }}
          </time>
          <a
            href="https://open-meteo.com/en/license"
            target="_blank"
            rel="noopener noreferrer"
            :title="t('widget.weather.attribution')"
            class="shrink-0 hover:text-white/70"
            @click.stop
          >Open-Meteo</a>
        </div>
      </div>
    </div>
  </div>

  <div v-else-if="state.status === 'loading'" class="flex h-full w-full items-center justify-center" :aria-label="t('common.loading')">
    <span class="h-6 w-6 animate-spin rounded-full border-2 border-white/20 border-t-white/70" />
  </div>

  <div v-else-if="state.status === 'error'" class="flex h-full w-full flex-col items-center justify-center gap-1 text-center text-white/50">
    <span aria-hidden="true" class="text-2xl">🌐</span>
    <span role="status" class="text-[10px]">{{ state.message }}</span>
    <button type="button" class="text-[10px] underline hover:text-white/80" @click.stop="refresh">{{ t('common.retry') }}</button>
  </div>
</template>
