<script setup lang="ts">
import { computed } from 'vue'
import type { ExchangeRateWidgetConfig } from '@/types/desktop'
import { loadExchangeRate, useRemoteData } from '@/features/providers'

/**
 * Exchange rates.
 *
 * Same colour convention as the stock widget (up = red, down = green) so the two financial widgets do
 * not contradict each other. With no configured pairs the widget asks for configuration rather than
 * firing a request with an empty payload.
 */

const props = defineProps<{
  size: 'small' | 'medium' | 'large' | 'tall' | 'xlarge'
  config?: ExchangeRateWidgetConfig
  t: (key: string, params?: Record<string, string | number>) => string
}>()

const pairs = computed(() => props.config?.pairs ?? [])

const handle = useRemoteData(
  (signal) => loadExchangeRate(pairs.value, signal),
  () => [pairs.value.map((pair) => `${pair.from}${pair.to}`).join(',')],
  { immediate: pairs.value.length > 0 },
)

const quotes = computed(() => {
  const state = handle.state.value
  return state.status === 'ready' ? state.data.data.quotes : []
})

const isSample = computed(() => handle.source.value === 'fixture')

function tone(value: number | undefined): string {
  if (value === undefined || value === 0) return 'text-white/60'
  return value > 0 ? 'text-[#e05c5c]' : 'text-[#4fae72]'
}
</script>

<template>
  <div class="relative flex h-full w-full flex-col overflow-hidden">
    <div class="flex items-center gap-1.5 px-3 pt-2">
      <span class="text-[11px] leading-none">💱</span>
      <span class="truncate text-[11px] font-semibold text-white/80">{{ t('widget.exchangeRate') }}</span>
      <span
        v-if="isSample"
        class="ml-auto rounded px-1 py-[1px] text-[8px] font-bold uppercase tracking-wide text-amber-300/80 ring-1 ring-amber-300/30"
      >
        {{ t('widget.dataSample') }}
      </span>
    </div>

    <div v-if="pairs.length === 0" class="flex flex-1 items-center justify-center px-3 text-center">
      <span class="text-[10px] leading-snug text-white/30">{{ t('widget.exchangeRate.empty') }}</span>
    </div>

    <div v-else-if="handle.state.value.status === 'loading'" class="flex flex-1 flex-col gap-1.5 px-3 py-2">
      <span v-for="row in 3" :key="row" class="h-2.5 animate-pulse rounded bg-white/[0.07]" />
    </div>

    <div v-else-if="handle.state.value.status === 'error'" class="flex flex-1 flex-col items-center justify-center gap-1.5 px-3 text-center">
      <span class="text-[10px] leading-snug text-red-300/80">{{ handle.state.value.message }}</span>
      <button type="button" class="text-[10px] text-white/45 underline hover:text-white/80" @click.stop="handle.refresh()">
        {{ t('common.retry') }}
      </button>
    </div>

    <div v-else class="min-h-0 flex-1 overflow-hidden px-3 py-1">
      <div v-for="quote in quotes" :key="`${quote.from}${quote.to}`" class="flex items-baseline justify-between py-1">
        <span class="text-[10.5px] text-white/70">{{ quote.from }} / {{ quote.to }}</span>
        <span class="text-right">
          <span class="block text-[11px] tabular-nums text-white/85">{{ quote.rate.toFixed(4) }}</span>
          <span v-if="quote.changePercent !== undefined" class="block text-[9px] tabular-nums" :class="tone(quote.changePercent)">
            {{ quote.changePercent > 0 ? '+' : '' }}{{ quote.changePercent.toFixed(2) }}%
          </span>
        </span>
      </div>
    </div>
  </div>
</template>
