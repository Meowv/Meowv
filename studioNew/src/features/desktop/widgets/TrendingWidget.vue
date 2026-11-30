<script setup lang="ts">
import { computed, onMounted, onUnmounted } from 'vue'
import { isAllowedLinkUrl } from '../utils/urlPolicy'
import type { GithubTrendingWidgetConfig } from '@/types/desktop'
import { loadTrending, useRemoteData, type TrendingKind, type TrendingPayload } from '@/features/providers'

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

const queryKey = computed(() => JSON.stringify([props.kind, props.config?.language, props.config?.since]))
const MAX_STALE_MS = 3 * 60 * 60 * 1000
let lastFeed: { key: string; data: TrendingPayload } | undefined

const { refresh, state } = useRemoteData(
  async (signal) => {
    const key = queryKey.value
    try {
      const result = await loadTrending(props.kind, { language: props.config?.language, since: props.config?.since }, signal)
      if (!signal.aborted) lastFeed = { key, data: result }
      return result
    } catch (error) {
      if (signal.aborted) throw error
      if (lastFeed?.key === key && lastFeed.data.items.length > 0 &&
        Date.now() - lastFeed.data.updatedAt < MAX_STALE_MS) {
        return { ...lastFeed.data, stale: true }
      }
      throw new Error(props.t('widget.trending.unavailable'))
    }
  },
  () => [queryKey.value],
)

let timer: ReturnType<typeof setInterval>
onMounted(() => {
  window.addEventListener('online', refresh)
  timer = setInterval(refresh, 30 * 60 * 1000)
})
onUnmounted(() => {
  window.removeEventListener('online', refresh)
  clearInterval(timer)
})

/** Large/xlarge have room for two columns; the original widens the list rather than the rows. */
const twoColumn = computed(() => props.size === 'large' || props.size === 'xlarge')
const feed = computed(() => {
  const current = state.value
  if (current.status === 'ready') return current.data
  if ((current.status === 'loading' || current.status === 'empty') && lastFeed?.key === queryKey.value &&
    Date.now() - lastFeed.data.updatedAt < MAX_STALE_MS) return lastFeed.data
  return null
})
const items = computed(() => feed.value?.items ?? [])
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

/** Native `<a href>` keeps middle-click, context-menu and modifier-click behaviour. */
function rowHref(url?: string): string | undefined {
  return isAllowedLinkUrl(url) ? url : undefined
}

function formatDuration(seconds: number): string {
  const pad = (value: number) => String(value).padStart(2, '0')
  const minutes = Math.floor(seconds / 60)
  const tail = pad(seconds % 60)
  return minutes < 60 ? `${minutes}:${tail}` : `${Math.floor(minutes / 60)}:${pad(minutes % 60)}:${tail}`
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
      <a
        v-else-if="kind === 'bbcNews'"
        href="https://www.bbc.com/news"
        target="_blank"
        rel="noopener noreferrer"
        class="flex min-w-0 items-center gap-1 text-[11px] font-semibold text-white/80 hover:underline"
        @pointerdown.stop
        @click.stop
      >
        <img v-if="feed?.feedImageUrl" :src="feed.feedImageUrl" class="h-4 w-8 shrink-0 object-contain" alt="" referrerpolicy="no-referrer" />
        <span class="truncate">BBC News</span>
      </a>
      <span v-else class="text-[11px] leading-none">{{ icon }}</span>
      <span v-if="kind !== 'bbcNews'" class="truncate text-[11px] font-semibold text-white/80">{{ label }}</span>
      <span v-if="period && kind === 'githubTrending'" class="shrink-0 text-[9px] text-white/55">
        {{ t(`widget.trending.${period}`) }}
      </span>
      <span v-if="feed?.stale" class="ml-auto shrink-0 text-[9px] text-amber-200" :title="updatedText">
        {{ t('widget.trending.stale') }}
      </span>
      <span v-else-if="updatedText" class="ml-auto shrink-0 text-[9px] tabular-nums text-white/40">{{ updatedText }}</span>
      <button
        type="button"
        class="shrink-0 rounded px-1 text-[13px] text-white/65 hover:bg-white/10 disabled:opacity-50"
        :class="{ 'ml-auto': !updatedText, 'animate-spin': state.status === 'loading' }"
        :aria-label="t('widget.trending.refresh')"
        :title="t('widget.trending.refresh')"
        :disabled="state.status === 'loading'"
        @pointerdown.stop
        @click.stop="refresh"
      >↻</button>
    </div>

    <!-- loading -->
    <div v-if="state.status === 'loading' && !items.length" class="flex flex-1 flex-col gap-1.5 px-3 py-2">
      <span v-for="row in 5" :key="row" class="h-2.5 animate-pulse rounded bg-white/[0.07]" :style="{ width: `${90 - row * 8}%` }" />
    </div>

    <!-- error -->
    <div v-else-if="state.status === 'error'" class="flex flex-1 flex-col items-center justify-center gap-1.5 px-3 text-center">
      <span role="status" class="text-[10px] leading-snug text-red-300/80">{{ state.message }}</span>
      <button type="button" class="text-[10px] text-white/45 underline transition-colors hover:text-white/80" @pointerdown.stop @click.stop="refresh">
        {{ t('common.retry') }}
      </button>
    </div>

    <!-- empty -->
    <div v-else-if="state.status === 'empty'" class="flex flex-1 items-center justify-center px-3">
      <span class="text-[10px] text-white/30">{{ t('widget.empty') }}</span>
    </div>

    <!-- ready -->
    <div
      v-else
      class="min-h-0 flex-1 touch-pan-y overflow-y-auto overscroll-contain px-2 py-1 no-scrollbar"
      :class="{ 'grid content-start grid-cols-2 gap-x-2': twoColumn }"
      @pointerdown.stop
      @click.stop
    >
      <a
        v-for="(item, index) in items"
        :key="`${item.title}-${index}`"
        :href="rowHref(item.url)"
        :target="rowHref(item.url) ? '_blank' : undefined"
        :rel="rowHref(item.url) ? 'noopener noreferrer' : undefined"
        :aria-disabled="rowHref(item.url) ? undefined : 'true'"
        class="flex w-full items-start gap-1.5 rounded px-1 py-[3px] text-left transition-colors"
        :class="rowHref(item.url) ? 'hover:bg-white/[0.06]' : 'cursor-default'"
        :title="item.title"
        @click.stop
      >
        <img
          v-if="kind === 'bilibiliHot' && item.coverUrl"
          :src="item.coverUrl"
          alt=""
          loading="lazy"
          referrerpolicy="no-referrer"
          class="aspect-video w-12 shrink-0 rounded bg-white/10 object-cover"
        />
        <span
          v-if="kind === 'weiboHot'"
          class="w-4 shrink-0 text-[9px] leading-snug tabular-nums"
          :class="(item.rank ?? index + 1) <= 3 ? 'font-bold text-rose-300' : 'text-white/40'"
        >{{ item.rank ?? index + 1 }}</span>
        <span class="min-w-0 flex-1">
          <span class="flex items-center gap-1 leading-snug text-white/85">
            <span class="text-[11px]" :class="kind === 'bbcNews' || kind === 'bilibiliHot' ? 'line-clamp-2' : 'truncate'">{{ item.title }}</span>
            <span v-if="item.tag" class="shrink-0 rounded bg-rose-400/20 px-1 text-[9px] text-rose-200">{{ item.tag }}</span>
          </span>
          <span v-if="item.description" class="block truncate text-[10px] leading-snug text-white/55">{{ item.description }}</span>
          <span class="flex flex-wrap gap-x-1.5 text-[9px] leading-snug text-white/55">
            <span v-if="item.language">{{ item.language }}</span>
            <span v-if="item.stars !== undefined">★ {{ countFormatter.format(item.stars) }}</span>
            <span v-if="item.gainedStars !== undefined && item.gainedStars > 0" class="text-emerald-300">+{{ countFormatter.format(item.gainedStars) }}</span>
            <span v-if="item.heat !== undefined && item.heat > 0">{{ countFormatter.format(item.heat) }}</span>
            <span v-if="item.creator" class="truncate">{{ item.creator }}</span>
            <span v-if="item.views !== undefined">{{ t('widget.trending.views', { count: countFormatter.format(item.views) }) }}</span>
            <span v-if="item.durationSeconds !== undefined">{{ formatDuration(item.durationSeconds) }}</span>
          </span>
        </span>
      </a>
    </div>
  </div>
</template>
