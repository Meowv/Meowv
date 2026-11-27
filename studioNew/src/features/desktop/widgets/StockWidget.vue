<script setup lang="ts">
import { computed } from 'vue'
import type { StockWidgetConfig } from '@/types/desktop'
import { loadStocks, useRemoteData } from '@/features/providers'

/**
 * Stock watchlist.
 *
 * Colour convention is the Chinese market's: **price up is red, price down is green** (the opposite of
 * the US convention). Getting this backwards would be a real usability bug for the target users.
 *
 * With an empty watchlist the widget asks for configuration instead of calling the provider — an empty
 * request would either 400 or return nothing, and neither is useful feedback.
 */

const props = defineProps<{
  size: 'small' | 'medium' | 'large' | 'tall' | 'xlarge'
  config?: StockWidgetConfig
  t: (key: string, params?: Record<string, string | number>) => string
}>()

const watchlist = computed(() => props.config?.watchlist ?? [])

const handle = useRemoteData(
  (signal) => loadStocks(watchlist.value, signal),
  () => [watchlist.value.map((entry) => entry.symbol).join(',')],
  { immediate: watchlist.value.length > 0 },
)

const quotes = computed(() => {
  const state = handle.state.value
  return state.status === 'ready' ? state.data.data.quotes : []
})

const isSample = computed(() => handle.source.value === 'fixture')

/** Chinese convention:上涨红、下跌绿. */
function tone(value: number): string {
  if (value > 0) return 'text-[#e05c5c]'
  if (value < 0) return 'text-[#4fae72]'
  return 'text-white/60'
}

function formatPrice(value: number): string {
  return value.toFixed(2)
}

function formatPercent(value: number): string {
  const sign = value > 0 ? '+' : ''
  return `${sign}${value.toFixed(2)}%`
}
</script>

<template>
  <div class="relative flex h-full w-full flex-col overflow-hidden">
    <div class="flex items-center gap-1.5 px-3 pt-2">
      <span class="text-[11px] leading-none">📈</span>
      <span class="truncate text-[11px] font-semibold text-white/80">{{ t('widget.stock') }}</span>
      <span
        v-if="isSample"
        class="ml-auto rounded px-1 py-[1px] text-[8px] font-bold uppercase tracking-wide text-amber-300/80 ring-1 ring-amber-300/30"
      >
        {{ t('widget.dataSample') }}
      </span>
    </div>

    <div v-if="watchlist.length === 0" class="flex flex-1 items-center justify-center px-3 text-center">
      <span class="text-[10px] leading-snug text-white/30">{{ t('widget.stock.empty') }}</span>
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

    <div v-else class="min-h-0 flex-1 overflow-hidden px-2 py-1">
      <div
        v-for="quote in quotes"
        :key="quote.symbol"
        class="flex items-baseline gap-1.5 rounded px-1 py-1"
      >
        <span class="min-w-0 flex-1">
          <span class="block truncate text-[10.5px] text-white/85">{{ quote.name || quote.symbol }}</span>
          <span class="block truncate text-[9px] text-white/30">{{ quote.symbol }} · {{ quote.market }}</span>
        </span>
        <span class="shrink-0 text-right">
          <span class="block text-[11px] tabular-nums" :class="tone(quote.change)">{{ formatPrice(quote.price) }}</span>
          <span class="block text-[9px] tabular-nums" :class="tone(quote.change)">{{ formatPercent(quote.changePercent) }}</span>
        </span>
      </div>
    </div>
  </div>
</template>
