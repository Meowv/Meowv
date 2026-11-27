<script setup lang="ts">
import { computed, onMounted, onUnmounted } from 'vue'
import { isAllowedLinkUrl } from '../utils/urlPolicy'
import type { GithubTrendingWidgetConfig, WidgetType } from '@/types/desktop'
import { loadTrending, useRemoteData, type TrendingPayload } from '@/features/providers'

/** Local alias so this component does not depend on a provider-internal type export. */
type TrendingKind = Extract<
  WidgetType,
  'githubTrending' | 'bilibiliHot' | 'xiaohongshuHot' | 'weiboHot' | 'bbcNews'
>

const props = defineProps<{
  kind: TrendingKind
  size: 'small' | 'medium' | 'large' | 'tall' | 'xlarge'
  config?: GithubTrendingWidgetConfig
  label: string
  language: string
  icon: string
  t: (key: string, params?: Record<string, string | number>) => string
}>()
const emit = defineEmits<{ (event: 'open-source', url: string): void }>()

const isLiveFeed = computed(() => props.kind === 'githubTrending' || props.kind === 'weiboHot')
const queryKey = computed(() => JSON.stringify([props.kind, props.config?.language, props.config?.since]))
const MAX_STALE_MS = 3 * 60 * 60 * 1000
let lastFeed: { key: string; data: TrendingPayload } | undefined

const handle = useRemoteData(
  async (signal) => {
    const key = queryKey.value
    try {
      const result = await loadTrending(props.kind, { language: props.config?.language, since: props.config?.since }, signal)
      if (!signal.aborted && isLiveFeed.value) lastFeed = { key, data: result.data }
      return result
    } catch (error) {
      if (signal.aborted || !isLiveFeed.value) throw error
      if (lastFeed?.key === key && lastFeed.data.items.length > 0 &&
        Date.now() - lastFeed.data.updatedAt < MAX_STALE_MS) {
        return { source: 'live' as const, data: { ...lastFeed.data, stale: true } }
      }
      throw new Error(props.t('widget.trending.unavailable'))
    }
  },
  () => [queryKey.value],
)

function refreshLive(): void {
  if (isLiveFeed.value) handle.refresh()
}

let timer: ReturnType<typeof setInterval>
onMounted(() => {
  window.addEventListener('online', refreshLive)
  timer = setInterval(refreshLive, 30 * 60 * 1000)
})
onUnmounted(() => {
  window.removeEventListener('online', refreshLive)
  clearInterval(timer)
})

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

const feed = computed(() => {
  const state = handle.state.value
  if (state.status === 'ready') return state.data.data
  if ((state.status === 'loading' || state.status === 'empty') && lastFeed?.key === queryKey.value &&
    Date.now() - lastFeed.data.updatedAt < MAX_STALE_MS) return lastFeed.data
  return null
})
const items = computed(() => {
  if (!feed.value) return []
  return isLiveFeed.value ? feed.value.items : feed.value.items.slice(0, maxRows.value)
})
const isSample = computed(() => handle.source.value === 'fixture')
const period = computed(() => feed.value?.period ?? props.config?.since)
const githubUrl = computed(() => {
  if (props.kind !== 'githubTrending') return undefined
  const requestedLanguage = props.config?.language?.trim()
  const language = requestedLanguage && /^(?!\.{1,2}$)[a-z\d+#._-]{1,40}$/i.test(requestedLanguage)
    ? requestedLanguage.toLowerCase()
    : ''
  const url = new URL(language ? `/trending/${encodeURIComponent(language)}` : '/trending', 'https://github.com')
  if (period.value) url.searchParams.set('since', period.value)
  return url.href
})

function openItem(url?: string): void {
  if (isAllowedLinkUrl(url)) window.open(url, '_blank', 'noopener,noreferrer')
}

const locale = computed(() => props.language === 'zh' ? 'zh-CN' : 'en')
const countFormatter = computed(() => new Intl.NumberFormat(locale.value, {
  notation: 'compact', maximumFractionDigits: 1,
}))
const updatedText = computed(() => feed.value
  ? new Intl.DateTimeFormat(locale.value, { hour: '2-digit', minute: '2-digit' }).format(feed.value.updatedAt)
  : '')
</script>

<template>
  <div class="flex h-full w-full flex-col overflow-hidden">
    <div class="flex shrink-0 items-center gap-1.5 px-3 pt-2">
      <button
        v-if="githubUrl"
        type="button"
        class="shrink-0 rounded p-0.5 text-[11px] leading-none hover:bg-white/10"
        :aria-label="t('widget.trending.openSource')"
        :title="t('widget.trending.openSource')"
        @pointerdown.stop
        @click.stop="emit('open-source', githubUrl)"
      >{{ icon }}</button>
      <span v-else class="text-[11px] leading-none">{{ icon }}</span>
      <span class="truncate text-[11px] font-semibold text-white/80">{{ label }}</span>
      <span
        v-if="isSample"
        class="ml-auto shrink-0 rounded px-1 py-[1px] text-[8px] font-bold uppercase tracking-wide text-amber-300/80 ring-1 ring-amber-300/30"
        :title="t('widget.dataSampleHint')"
      >
        {{ t('widget.dataSample') }}
      </span>
      <span v-if="period && kind === 'githubTrending'" class="shrink-0 text-[9px] text-white/55">
        {{ t(`widget.trending.${period}`) }}
      </span>
      <span v-if="feed?.stale" class="ml-auto shrink-0 text-[9px] text-amber-200" :title="updatedText">
        {{ t('widget.trending.stale') }}
      </span>
      <span v-else-if="updatedText && !isSample" class="ml-auto shrink-0 text-[9px] tabular-nums text-white/40">{{ updatedText }}</span>
      <button
        v-if="isLiveFeed"
        type="button"
        class="shrink-0 rounded px-1 text-[13px] text-white/65 hover:bg-white/10 disabled:opacity-50"
        :class="{ 'ml-auto': !updatedText }"
        :aria-label="t('widget.trending.refresh')"
        :title="t('widget.trending.refresh')"
        :disabled="handle.state.value.status === 'loading'"
        @pointerdown.stop
        @click.stop="handle.refresh()"
      >↻</button>
    </div>

    <!-- loading -->
    <div v-if="handle.state.value.status === 'loading' && !items.length" class="flex flex-1 flex-col gap-1.5 px-3 py-2">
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
    <div
      v-else
      class="min-h-0 flex-1 px-2 py-1"
      :class="[
        twoColumn && 'grid content-start grid-cols-2 gap-x-2',
        isLiveFeed ? 'touch-pan-y overflow-y-auto overscroll-contain no-scrollbar' : 'overflow-hidden',
      ]"
      @pointerdown="isLiveFeed && $event.stopPropagation()"
      @click="isLiveFeed && $event.stopPropagation()"
    >
      <button
        v-for="(item, index) in items"
        :key="`${item.title}-${index}`"
        type="button"
        class="flex w-full items-baseline gap-1.5 rounded px-1 py-[3px] text-left transition-colors hover:bg-white/[0.06]"
        :title="item.title"
        @click.stop="openItem(item.url)"
      >
        <span
          v-if="kind !== 'githubTrending'"
          class="w-4 shrink-0 text-[9px] tabular-nums"
          :class="kind === 'weiboHot' && (item.rank ?? index + 1) <= 3 ? 'font-bold text-rose-300' : 'text-white/40'"
        >{{ item.rank ?? index + 1 }}</span>
        <span class="min-w-0 flex-1">
          <span class="flex items-center gap-1 leading-snug text-white/85">
            <span class="truncate text-[11px]">{{ item.title }}</span>
            <span v-if="item.tag" class="shrink-0 rounded bg-rose-400/20 px-1 text-[9px] text-rose-200">{{ item.tag }}</span>
          </span>
          <span v-if="item.description" class="block truncate text-[10px] leading-snug text-white/55">{{ item.description }}</span>
          <span v-if="isLiveFeed" class="flex flex-wrap gap-x-1.5 text-[9px] leading-snug text-white/55">
            <span v-if="item.language">{{ item.language }}</span>
            <span v-if="item.stars !== undefined">★ {{ countFormatter.format(item.stars) }}</span>
            <span v-if="item.gainedStars !== undefined && item.gainedStars > 0" class="text-emerald-300">+{{ countFormatter.format(item.gainedStars) }}</span>
            <span v-if="item.heat !== undefined && item.heat > 0">{{ countFormatter.format(item.heat) }}</span>
          </span>
          <span v-else-if="item.meta || item.extra" class="block truncate text-[9px] leading-snug text-white/30">
            {{ item.extra ? `${item.extra} · ` : '' }}{{ item.meta }}
          </span>
        </span>
      </button>
    </div>
  </div>
</template>
