<script setup lang="ts">
import { computed } from 'vue'
import type { GithubTrendingWidgetConfig, WidgetType } from '@/types/desktop'
import { loadTrending, useRemoteData } from '@/features/providers'

/** Local alias so this component does not depend on a provider-internal type export. */
type TrendingKind = Extract<
  WidgetType,
  'githubTrending' | 'bilibiliHot' | 'xiaohongshuHot' | 'weiboHot' | 'bbcNews'
>

/**
 * Trending / news list.
 *
 * One component serves all five feed widgets (github, bilibili, xiaohongshu, weibo, bbc) because they
 * differ only in endpoint, icon and language. The four required states are explicit:
 * loading → skeleton rows, empty → "no items", error → message with retry, ready → list.
 *
 * When the provider API is not deployed yet and this is a dev build, `useRemoteData` falls back to a
 * labelled sample; the `SAMPLE` badge makes that visible so a screenshot can never be mistaken for
 * live data.
 */

const props = defineProps<{
  kind: TrendingKind
  size: 'small' | 'medium' | 'large' | 'tall' | 'xlarge'
  config?: GithubTrendingWidgetConfig
  label: string
  icon: string
  t: (key: string, params?: Record<string, string | number>) => string
}>()

const handle = useRemoteData(
  (signal) =>
    loadTrending(props.kind, { language: props.config?.language, since: props.config?.since }, signal),
  () => [props.kind, props.config?.language, props.config?.since],
)

/** Large/xlarge have room for two columns; the original widens the list rather than the rows. */
const twoColumn = computed(() => props.size === 'large' || props.size === 'xlarge')
const maxRows = computed(() => {
  switch (props.size) {
    case 'large':
      return 10
    case 'tall':
      return 12
    case 'xlarge':
      return 14
    default:
      return 5
  }
})

const items = computed(() => {
  const state = handle.state.value
  if (state.status !== 'ready') return []
  return state.data.data.items.slice(0, maxRows.value)
})

const isSample = computed(() => handle.source.value === 'fixture')

function openItem(url?: string): void {
  if (!url) return
  window.open(url, '_blank', 'noopener,noreferrer')
}

const updatedText = computed(() => {
  const state = handle.state.value
  if (state.status !== 'ready') return ''
  return new Intl.DateTimeFormat('zh-CN', { hour: '2-digit', minute: '2-digit' }).format(new Date(state.data.data.updatedAt))
})
</script>

<template>
  <div class="flex h-full w-full flex-col overflow-hidden">
    <div class="flex shrink-0 items-center gap-1.5 px-3 pt-2">
      <span class="text-[11px] leading-none">{{ icon }}</span>
      <span class="truncate text-[11px] font-semibold text-white/80">{{ label }}</span>
      <span
        v-if="isSample"
        class="ml-auto shrink-0 rounded px-1 py-[1px] text-[8px] font-bold uppercase tracking-wide text-amber-300/80 ring-1 ring-amber-300/30"
        :title="t('widget.dataSampleHint')"
      >
        {{ t('widget.dataSample') }}
      </span>
      <span v-else-if="updatedText" class="ml-auto shrink-0 text-[9px] tabular-nums text-white/25">{{ updatedText }}</span>
    </div>

    <!-- loading -->
    <div v-if="handle.state.value.status === 'loading'" class="flex flex-1 flex-col gap-1.5 px-3 py-2">
      <span v-for="row in 5" :key="row" class="h-2.5 animate-pulse rounded bg-white/[0.07]" :style="{ width: `${90 - row * 8}%` }" />
    </div>

    <!-- error -->
    <div v-else-if="handle.state.value.status === 'error'" class="flex flex-1 flex-col items-center justify-center gap-1.5 px-3 text-center">
      <span class="text-[10px] leading-snug text-red-300/80">{{ handle.state.value.message }}</span>
      <button type="button" class="text-[10px] text-white/45 underline transition-colors hover:text-white/80" @click.stop="handle.refresh()">
        {{ t('common.retry') }}
      </button>
    </div>

    <!-- empty -->
    <div v-else-if="handle.state.value.status === 'empty'" class="flex flex-1 items-center justify-center px-3">
      <span class="text-[10px] text-white/30">{{ t('widget.empty') }}</span>
    </div>

    <!-- ready -->
    <div v-else class="min-h-0 flex-1 overflow-hidden px-2 py-1" :class="twoColumn ? 'grid grid-cols-2 gap-x-2' : ''">
      <button
        v-for="(item, index) in items"
        :key="`${item.title}-${index}`"
        type="button"
        class="flex w-full items-baseline gap-1.5 rounded px-1 py-[3px] text-left transition-colors hover:bg-white/[0.06]"
        :title="item.title"
        @click.stop="openItem(item.url)"
      >
        <span class="w-3 shrink-0 text-[9px] tabular-nums text-white/25">{{ index + 1 }}</span>
        <span class="min-w-0 flex-1">
          <span class="block truncate text-[10.5px] leading-snug text-white/85">{{ item.title }}</span>
          <span v-if="item.meta || item.extra" class="block truncate text-[9px] leading-snug text-white/30">
            {{ item.extra ? `${item.extra} · ` : '' }}{{ item.meta }}
          </span>
        </span>
      </button>
    </div>
  </div>
</template>
