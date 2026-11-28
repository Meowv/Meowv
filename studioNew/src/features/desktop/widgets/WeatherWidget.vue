<script setup lang="ts">
import { computed, inject, onMounted, onUnmounted } from 'vue'
import { BOOT_RESULT_KEY } from '@/app/keys'
import { ApiError } from '@/core/api'
import type { WeatherWidgetConfig } from '@/types/desktop'
import { loadWeather, useRemoteData, type WeatherPayload } from '@/features/providers'
import { isRecentWeather, readWeatherCache, saveWeatherCache } from '@/features/providers/weatherCache'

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
  <div class="flex h-full w-full flex-col justify-center overflow-hidden px-3.5 py-2.5 select-none">
    <template v-if="data">
      <div v-if="size === 'small'" class="flex min-w-0 items-center justify-center gap-2.5">
        <span aria-hidden="true" class="text-[24px] leading-none">{{ data.icon }}</span>
        <span class="text-[24px] font-light leading-none tabular-nums text-white">{{ degrees }}</span>
        <div class="min-w-0 leading-tight">
          <p class="truncate text-[12px] font-medium text-white/85">{{ data.city }}</p>
          <p class="truncate text-[10px] text-white/60">{{ data.condition }} {{ range }}</p>
        </div>
      </div>

      <template v-else>
        <div class="flex min-w-0 items-start justify-between gap-2">
          <div class="min-w-0">
            <p class="text-[34px] font-extralight leading-none tabular-nums text-white">{{ degrees }}</p>
            <p class="mt-1 truncate text-[12px] text-white/70">{{ data.condition }}</p>
            <p class="truncate text-[11px] text-white/50">{{ data.city }}</p>
          </div>
          <span aria-hidden="true" class="text-[36px] leading-none">{{ data.icon }}</span>
        </div>
        <dl class="mt-2 flex justify-between gap-1 border-t border-white/10 pt-1.5 text-center tabular-nums">
          <div v-if="data.feelsLike !== undefined">
            <dt class="text-[9px] text-white/45">{{ t('widget.weather.feelsLike') }}</dt>
            <dd class="text-xs text-white/85">{{ Math.round(data.feelsLike) }}°</dd>
          </div>
          <div v-if="data.humidity !== undefined">
            <dt class="text-[9px] text-white/45">{{ t('widget.weather.humidity') }}</dt>
            <dd class="text-xs text-white/85">{{ Math.round(data.humidity) }}%</dd>
          </div>
          <div v-if="range">
            <dt class="text-[9px] text-white/45">{{ t('widget.weather.range') }}</dt>
            <dd class="text-xs text-white/85">{{ range }}</dd>
          </div>
          <div v-if="data.windSpeed !== undefined">
            <dt class="text-[9px] text-white/45">{{ t('widget.weather.wind') }}</dt>
            <dd class="text-xs whitespace-nowrap text-white/85">{{ data.windSpeed }} m/s</dd>
          </div>
        </dl>
      </template>

      <div class="mt-0.5 flex min-w-0 items-center justify-between gap-1 text-[9px] leading-tight">
        <button
          v-if="data.stale"
          type="button"
          :title="t('widget.weather.updatedAt', { time: updatedTime })"
          :disabled="state.status === 'loading'"
          class="truncate text-amber-200 underline disabled:no-underline"
          @click.stop="refresh"
        >{{ t('widget.weather.stale') }}</button>
        <time
          v-else-if="size !== 'small'"
          :datetime="new Date(data.updatedAt).toISOString()"
          class="truncate text-white/45"
        >{{ t('widget.weather.updatedAt', { time: updatedTime }) }}</time>
        <a
          href="https://open-meteo.com/en/license"
          target="_blank"
          rel="noopener noreferrer"
          :title="t('widget.weather.attribution')"
          class="ml-auto shrink-0 text-white/45 hover:text-white/85"
          @click.stop
        >Open-Meteo</a>
      </div>
    </template>

    <div v-else-if="state.status === 'loading'" class="flex flex-1 items-center justify-center" :aria-label="t('common.loading')">
      <span class="h-8 w-20 animate-pulse rounded bg-white/[0.08]" />
    </div>

    <div v-else-if="state.status === 'error'" class="flex flex-1 flex-col items-center justify-center gap-1.5 text-center">
      <span role="status" class="text-[10px] leading-snug text-red-300/80">{{ state.message }}</span>
      <button type="button" class="text-[10px] text-white/55 underline hover:text-white/85" @click.stop="refresh">
        {{ t('common.retry') }}
      </button>
    </div>
  </div>
</template>
