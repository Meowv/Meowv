<script setup lang="ts">
import { computed } from 'vue'
import type { WeatherWidgetConfig } from '@/types/desktop'
import { loadWeather, useRemoteData } from '@/features/providers'

/**
 * Weather.
 *
 * States: loading → placeholder, ready → icon/temperature/city, error → message + retry. There is no
 * "empty" state because a weather response either has a reading or fails; inventing an empty state
 * would just hide the failure.
 *
 * The unit comes from the widget config and is forwarded to the provider, so switching to °F is a
 * server-side conversion rather than a client-side guess.
 */

const props = defineProps<{
  size: 'small' | 'medium' | 'large' | 'tall' | 'xlarge'
  config?: WeatherWidgetConfig
  t: (key: string, params?: Record<string, string | number>) => string
}>()

const unit = computed<'C' | 'F'>(() => (props.config?.unit === 'F' ? 'F' : 'C'))
const city = computed(() => props.config?.city ?? '')

const handle = useRemoteData(
  (signal) => loadWeather(city.value, unit.value, signal),
  () => [city.value, unit.value],
)

const data = computed(() => {
  const state = handle.state.value
  return state.status === 'ready' ? state.data.data : null
})

const isSample = computed(() => handle.source.value === 'fixture')
const degrees = computed(() => (data.value ? `${Math.round(data.value.temperature)}°${data.value.unit}` : '—'))
</script>

<template>
  <div class="relative flex h-full w-full flex-col justify-between overflow-hidden px-4 py-3">
    <span
      v-if="isSample"
      class="absolute right-2 top-2 rounded px-1 py-[1px] text-[8px] font-bold uppercase tracking-wide text-amber-300/80 ring-1 ring-amber-300/30"
      :title="t('widget.dataSampleHint')"
    >
      {{ t('widget.dataSample') }}
    </span>

    <!-- loading -->
    <div v-if="handle.state.value.status === 'loading'" class="flex flex-1 items-center justify-center">
      <span class="h-8 w-20 animate-pulse rounded bg-white/[0.08]" />
    </div>

    <!-- error -->
    <div v-else-if="handle.state.value.status === 'error'" class="flex flex-1 flex-col items-center justify-center gap-1.5 text-center">
      <span class="text-[10px] leading-snug text-red-300/80">{{ handle.state.value.message }}</span>
      <button type="button" class="text-[10px] text-white/45 underline hover:text-white/80" @click.stop="handle.refresh()">
        {{ t('common.retry') }}
      </button>
    </div>

    <!-- small -->
    <template v-else-if="data && size === 'small'">
      <div class="flex items-center justify-center gap-2">
        <span class="text-[24px] leading-none">{{ data.icon }}</span>
        <span class="text-[24px] font-light leading-none tabular-nums text-white">{{ degrees }}</span>
        <span class="ml-auto max-w-[45%] truncate text-[10px] text-white/45">{{ data.city }}</span>
      </div>
    </template>

    <!-- medium and up -->
    <template v-else-if="data">
      <div class="flex items-start justify-between">
        <div>
          <p class="text-[34px] font-extralight leading-none tabular-nums text-white">{{ degrees }}</p>
          <p class="mt-1 text-[12px] text-white/70">{{ data.condition }}</p>
        </div>
        <span class="text-[30px] leading-none">{{ data.icon }}</span>
      </div>

      <div class="mt-2">
        <p class="truncate text-[12px] font-medium text-white/85">{{ data.city || t('widget.weather.unknownCity') }}</p>
        <p class="mt-0.5 flex gap-2 text-[10px] tabular-nums text-white/35">
          <span v-if="data.humidity !== undefined">{{ t('widget.weather.humidity') }} {{ data.humidity }}%</span>
          <span v-if="data.windSpeed !== undefined">{{ t('widget.weather.wind') }} {{ data.windSpeed }} m/s</span>
        </p>
      </div>
    </template>
  </div>
</template>
