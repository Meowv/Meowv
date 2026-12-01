<script setup lang="ts">
import { computed } from 'vue'
import type { DesktopItem, GithubTrendingWidgetConfig } from '@/types/desktop'
import { loadTrending, useRemoteData, type TrendingKind } from '@/features/providers'
import { isAllowedLinkUrl } from '../utils/urlPolicy'

/**
 * Trending detail window.
 *
 * The reference opens its own `TrendingModal` when a ranking widget is clicked: a ranked, denser
 * list than the tile, with the source accent colour. Sizes and type scale follow that modal.
 */

const props = defineProps<{
  item: DesktopItem
  t: (key: string, params?: Record<string, string | number>) => string
  language: string
}>()

const KIND: Record<string, { kind: TrendingKind; title: string; accent: string }> = {
  githubTrending: { kind: 'githubTrending', title: 'GitHub Trending', accent: '#72d565' },
  bilibiliHot: { kind: 'bilibiliHot', title: 'Bilibili Hot', accent: '#00A1D6' },
  weiboHot: { kind: 'weiboHot', title: 'Weibo Hot', accent: '#E6162D' },
  bbcNews: { kind: 'bbcNews', title: 'BBC News', accent: '#BB1919' },
}

const meta = computed(() => KIND[props.item.widgetType ?? ''] ?? KIND.githubTrending!)
const config = computed<GithubTrendingWidgetConfig | undefined>(() => props.item.widgetConfig as GithubTrendingWidgetConfig | undefined)
const queryKey = computed(() => JSON.stringify([meta.value.kind, config.value?.language, config.value?.since]))

const { state, refresh } = useRemoteData(
  async (signal) => loadTrending(meta.value.kind, {
    language: config.value?.language,
    since: config.value?.since,
  }, signal),
  () => [queryKey.value],
)

const items = computed(() => state.value.status === 'ready' ? state.value.data.items : [])
const chinese = computed(() => props.language.startsWith('zh'))

function formatStars(n: number): string {
  return n >= 1000 ? `${(n / 1000).toFixed(1).replace(/\.0$/, '')}k` : String(n)
}
function formatCount(n: number): string {
  if (n >= 10000) return `${(n / 10000).toFixed(1).replace(/\.0$/, '')}万`
  if (n >= 1000) return `${(n / 1000).toFixed(1).replace(/\.0$/, '')}k`
  return String(n)
}
function formatDuration(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${(seconds % 60).toString().padStart(2, '0')}`
}
function href(url?: string): string | undefined {
  return isAllowedLinkUrl(url) ? url : undefined
}
const LANGUAGE_COLORS: Record<string, string> = {
  JavaScript: '#f1e05a', TypeScript: '#3178c6', Python: '#3572A5', Java: '#b07219',
  Go: '#00ADD8', Rust: '#dea584', C: '#555555', 'C++': '#f34b7d', 'C#': '#178600',
  Ruby: '#701516', Swift: '#F05138', Kotlin: '#A97BFF', Dart: '#00B4AB',
  PHP: '#4F5D95', Lua: '#000080', Shell: '#89e051', Vue: '#41b883', HTML: '#e34c26',
  CSS: '#563d7c', Jupyter: '#DA5B0B', R: '#198CE7', Scala: '#c22d40',
}
const TAG_COLORS: Record<string, string> = {
  '热': '#FF8C00', '沸': '#FF4500', '爆': '#FF0000', '新': '#1890FF', '暖': '#FF69B4',
}
const periodLabel = computed(() => config.value?.since === 'weekly'
  ? (chinese.value ? '本周' : 'this week')
  : config.value?.since === 'monthly'
    ? (chinese.value ? '本月' : 'this month')
    : (chinese.value ? '今天' : 'today'))
</script>

<template>
  <div class="flex h-full min-h-0 flex-col text-white">
    <div class="flex shrink-0 items-center justify-between border-b border-white/10 px-4 py-3">
      <div class="flex items-center gap-2">
        <span class="h-2.5 w-2.5 rounded-full" :style="{ background: meta.accent }" />
        <span class="text-[15px] font-semibold text-white/90">{{ meta.title }}</span>
      </div>
      <button
        type="button"
        class="rounded-lg p-1 text-white/40 transition-colors hover:bg-white/10 hover:text-white"
        :aria-label="t('widget.trending.refresh')"
        @click="refresh"
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M21 12a9 9 0 1 1-6.22-8.56" stroke-linecap="round" />
        </svg>
      </button>
    </div>

    <div class="no-scrollbar min-h-0 flex-1 overflow-y-auto px-2 py-3 sm:px-3">
      <div v-if="state.status === 'loading' && !items.length" class="flex h-full items-center justify-center">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2" class="animate-spin opacity-30">
          <path d="M12 2v4m0 12v4m-7.07-3.93l2.83-2.83m8.48-8.48l2.83-2.83M2 12h4m12 0h4M4.93 4.93l2.83 2.83m8.48 8.48l2.83 2.83" />
        </svg>
      </div>
      <div v-else-if="state.status === 'error'" class="flex h-full flex-col items-center justify-center gap-2 text-center">
        <span role="status" class="text-[12px] text-white/30">{{ chinese ? '加载失败' : 'Failed to load' }}</span>
        <button type="button" class="text-[11px] transition-colors" :style="{ color: meta.accent }" @click="refresh">{{ t('common.retry') }}</button>
      </div>

      <a
        v-for="(row, index) in items"
        v-else
        :key="`${row.title}-${index}`"
        :href="href(row.url)"
        :target="href(row.url) ? '_blank' : undefined"
        :rel="href(row.url) ? 'noopener noreferrer' : undefined"
        :aria-disabled="href(row.url) ? undefined : 'true'"
        class="flex items-start gap-2.5 rounded-xl px-3 py-2.5 transition-colors hover:bg-white/[0.06]"
        :class="href(row.url) ? 'cursor-pointer' : 'cursor-default'"
      >
        <span
          class="mt-0.5 w-5 shrink-0 text-right font-mono text-[11px]"
          :class="index < 3 ? 'font-bold' : 'text-white/25'"
          :style="index < 3 ? { color: meta.accent } : undefined"
        >{{ row.rank ?? index + 1 }}</span>
        <div class="min-w-0 flex-1">
          <span class="text-[13px] font-medium text-white/85">{{ row.title }}</span>
          <p v-if="row.description" class="mt-0.5 line-clamp-2 text-[12px] leading-snug text-white/40">{{ row.description }}</p>
          <div v-if="row.language || row.stars !== undefined || row.gainedStars !== undefined" class="mt-1 flex flex-wrap items-center gap-3 text-[11px] text-white/35">
            <span v-if="row.language" class="flex items-center gap-1">
              <span class="h-2.5 w-2.5 rounded-full" :style="{ backgroundColor: LANGUAGE_COLORS[row.language] ?? '#888' }" />
              {{ row.language }}
            </span>
            <span v-if="row.stars !== undefined">★ {{ formatStars(row.stars) }}</span>
            <span v-if="row.gainedStars !== undefined && row.gainedStars > 0" class="text-[#72d565]/70">
              +{{ formatStars(row.gainedStars) }} {{ periodLabel }}
            </span>
            <span v-if="row.tag" class="rounded px-1 py-0.5 text-[10px] font-bold" :style="{ color: TAG_COLORS[row.tag] ?? '#888', backgroundColor: `${TAG_COLORS[row.tag] ?? '#888'}20` }">
              {{ row.tag }}
            </span>
            <span v-if="row.heat !== undefined && row.heat > 0">{{ formatCount(row.heat) }}</span>
            <span v-if="row.creator">{{ row.creator }}</span>
            <span v-if="row.views !== undefined">{{ formatCount(row.views) }}</span>
            <span v-if="row.durationSeconds !== undefined">{{ formatDuration(row.durationSeconds) }}</span>
          </div>
        </div>
      </a>
    </div>
  </div>
</template>
