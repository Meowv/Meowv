<script setup lang="ts">
import { intlLocale } from '@/i18n'
import { computed, onBeforeUnmount, watch } from 'vue'
import { dismissToastKey, showToast } from '@/shared/composables/useToast'
import type { WidgetDetailProps } from '../contract'
import type { WidgetConfig } from '@/domain/widget'
import { loadTrending } from './loadTrending'
import { useRemoteData } from '@/shared/composables/useRemoteData'
import type { TrendingKind } from './types'
import { isAllowedLinkUrl } from '@/shared/urlPolicy'
import { StudioIcon } from '@/shared/icons'

/**
 * 热榜详情窗口。
 *
 * 参考实现点击榜单组件时打开自己的 `TrendingModal`：比磁贴更密集的带排名列表，
 * 并使用来源对应的强调色。尺寸与字号遵循该弹窗。
 */

const props = defineProps<WidgetDetailProps>()

const KIND: Record<string, { kind: TrendingKind; title: string; accent: string }> = {
  githubTrending: { kind: 'githubTrending', title: 'GitHub Trending', accent: 'var(--accent)' },
  bilibiliHot: { kind: 'bilibiliHot', title: 'Bilibili Hot', accent: '#00A1D6' },
  weiboHot: { kind: 'weiboHot', title: 'Weibo Hot', accent: '#E6162D' },
}

const meta = computed(() => KIND[props.item.widgetType ?? ''] ?? KIND.githubTrending!)
const config = computed<WidgetConfig<'githubTrending'> | undefined>(() => props.item.widgetConfig as WidgetConfig<'githubTrending'> | undefined)
const queryKey = computed(() => JSON.stringify([meta.value.kind, config.value?.language, config.value?.since]))

const { state, refresh } = useRemoteData(
  async (signal) => loadTrending(meta.value.kind, {
    language: config.value?.language,
    since: config.value?.since,
  }, signal),
  () => [queryKey.value],
  { enabled: () => !props.minimized },
)

const loadToastKey = `trending-detail:${props.item.id}`
watch([state, () => props.minimized], ([result, minimized]) => {
  if (!minimized && result.status === 'error') {
    showToast(`${meta.value.title} · ${props.t('widget.trending.loadFailed')}`, {
      kind: 'error', key: loadToastKey,
      action: { label: props.t('common.retry'), run: refresh },
    })
  } else {
    dismissToastKey(loadToastKey)
  }
})
onBeforeUnmount(() => dismissToastKey(loadToastKey))

const items = computed(() => state.value.status === 'ready' ? state.value.data.items : [])

const countFormat = computed(() => new Intl.NumberFormat(intlLocale(props.language), {
  notation: 'compact', maximumFractionDigits: 1,
}))
function formatCount(n: number): string {
  return countFormat.value.format(n)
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
  ? props.t('widget.trending.weekly')
  : config.value?.since === 'monthly'
    ? props.t('widget.trending.monthly')
    : props.t('widget.calendar.today'))
</script>

<template>
  <div class="flex h-full min-h-0 flex-col text-white">
    <div class="flex shrink-0 items-center justify-between border-b border-transparent px-4 py-3">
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
            <span v-if="row.stars !== undefined" class="flex items-center gap-1">
              <StudioIcon name="star" variant="line" :size="11" />{{ formatCount(row.stars) }}
            </span>
            <span v-if="row.gainedStars !== undefined && row.gainedStars > 0" class="text-[var(--accent)]/70">
              +{{ formatCount(row.gainedStars) }} {{ periodLabel }}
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
