<script setup lang="ts">
import { intlLocale } from '@/i18n'
import { computed, ref, shallowRef, onMounted, onUnmounted } from 'vue'
import { isAllowedLinkUrl } from '@/shared/urlPolicy'
import type { WidgetConfig } from '@/domain/widget'
import type { WidgetSize } from '@/domain/desktop'
import { getFaviconBaseUrl } from '@/shared/site-icons/icons'
import { loadTrending } from './loadTrending'
import { useRemoteData } from '@/shared/composables/useRemoteData'
import type { TrendingPayload } from '@/core/api/types'
import type { TrendingKind } from './types'
import { useSiteIcon } from '@/shared/site-icons/useSiteIcon'
import { useWidgetRefreshToast } from '../runtime/useWidgetRefreshToast'
import { StudioIcon } from '@/shared/icons'

/**
 * 热榜：GitHub、微博与哔哩哔哩。
 *
 * 头部节奏（`px-3 pt-2.5 pb-1.5`、18px 品牌标记 + 13px 半粗标签、12px 刷新图标）、
 * 行密度与各来源的元信息行转录自参考组件。
 */

const props = defineProps<{
  kind: TrendingKind
  size: WidgetSize
  config?: WidgetConfig<'githubTrending'>
  label: string
  language: string
  previewData?: TrendingPayload
  icon: string
  t: (key: string, params?: Record<string, string | number>) => string
}>()
const emit = defineEmits<{ (event: 'open-source', url: string): void }>()

const queryKey = computed(() => JSON.stringify([props.kind, props.config?.language, props.config?.since]))
const MAX_STALE_MS = 3 * 60 * 60 * 1000
let lastFeed: { key: string; data: TrendingPayload } | undefined

const { state, refresh } = props.previewData
  ? { state: shallowRef({ status: 'ready' as const, data: props.previewData }), refresh: () => {} }
  : useRemoteData(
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
  if (props.previewData) return
  window.addEventListener('online', refresh)
  timer = setInterval(refresh, 30 * 60 * 1000)
})
onUnmounted(() => {
  if (props.previewData) return
  window.removeEventListener('online', refresh)
  clearInterval(timer)
})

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

/** 使用原生 `<a href>` 以保留中键、右键菜单与修饰键点击行为。 */
function rowHref(url?: string): string | undefined {
  return isAllowedLinkUrl(url) ? url : undefined
}

/** 参照参考实现的格式：1.2k / 1.2万，不用 Intl 的大写 K。 */
const countFormat = computed(() => new Intl.NumberFormat(intlLocale(props.language), {
  notation: 'compact', maximumFractionDigits: 1,
}))
function formatCount(n: number): string {
  return countFormat.value.format(n)
}


function formatDuration(seconds: number): string {
  const minutes = Math.floor(seconds / 60)
  return `${minutes}:${(seconds % 60).toString().padStart(2, '0')}`
}

const refreshFromControl = useWidgetRefreshToast(() => state.value, refresh, () =>
  `${props.label} · ${props.t('widget.trending.loadFailed')}`,
)
const retryClass = computed(() => isWeibo.value
  ? 'text-[#E6162D]/70 hover:text-[#E6162D]'
  : isBilibili.value
    ? 'text-[#00A1D6]/70 hover:text-[#00A1D6]'
    : 'text-[var(--accent)]/70 hover:text-[var(--accent)]')

const isGithub = computed(() => props.kind === 'githubTrending')
const isWeibo = computed(() => props.kind === 'weiboHot')
const isBilibili = computed(() => props.kind === 'bilibiliHot')
const headerLabel = computed(() => isGithub.value ? 'Trending' : props.label)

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

/** favicon 代理前缀仅在 bootstrap 后存在；组件测试可能在此之前挂载。 */
function faviconBase(): string {
  if (props.previewData) return ''
  try {
    return getFaviconBaseUrl()
  } catch {
    return ''
  }
}

const { icon: weiboIcon, imageSrc: weiboImage, onImageError: onWeiboImageError } = useSiteIcon(
  () => ({ type: 'link', title: 'Weibo', url: 'https://weibo.com' }),
  faviconBase,
)
const rowsPane = ref<HTMLElement | null>(null)
const rowsHeight = ref(0)
let rowsObserver: ResizeObserver | undefined
const rowHeight = computed(() => isBilibili.value ? 60 : isWeibo.value ? 34 : 52)
const maxRows = computed(() => {
  const bySize = props.size === 'tall' || props.size === 'xlarge' ? 6 : 3
  return rowsHeight.value ? Math.min(bySize, Math.floor(rowsHeight.value / rowHeight.value)) : bySize
})
const visibleRows = computed(() => items.value.slice(0, maxRows.value))

onMounted(() => {
  const pane = rowsPane.value
  if (!pane || typeof ResizeObserver === 'undefined') return
  rowsObserver = new ResizeObserver(([entry]) => {
    if (entry) rowsHeight.value = entry.contentRect.height
  })
  rowsObserver.observe(pane)
})
onUnmounted(() => rowsObserver?.disconnect())
</script>

<template>
  <div class="flex h-full w-full select-none flex-col overflow-hidden">
    <!-- 头部：品牌标记 + 标签 +（GitHub 周期标记）+ 刷新 -->
    <div
      class="flex shrink-0 items-center justify-between pt-2.5 pb-1.5"
      :class="isWeibo ? 'px-2' : 'px-3'"
    >
      <div class="flex min-w-0 items-center gap-2">
        <button
          v-if="isGithub && githubUrl"
          type="button"
          class="grid h-6 w-6 shrink-0 place-items-center rounded-full text-white/80 transition-colors hover:bg-white/10 hover:text-white"
          :aria-label="t('widget.trending.openSource')"
          :title="t('widget.trending.openSource')"
          @pointerdown.stop
          @click.stop="emit('open-source', githubUrl)"
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
            <path d="M12 0C5.37 0 0 5.37 0 12c0 5.31 3.435 9.795 8.205 11.385.6.105.825-.255.825-.57 0-.285-.015-1.23-.015-2.235-3.015.555-3.795-.735-4.035-1.41-.135-.345-.72-1.41-1.23-1.695-.42-.225-1.02-.78-.015-.795.945-.015 1.62.87 1.845 1.23 1.08 1.815 2.805 1.305 3.495.99.105-.78.42-1.305.765-1.605-2.67-.3-5.46-1.335-5.46-5.925 0-1.305.465-2.385 1.23-3.225-.12-.3-.54-1.53.12-3.18 0 0 1.005-.315 3.3 1.23.96-.27 1.98-.405 3-.405s2.04.135 3 .405c2.295-1.56 3.3-1.23 3.3-1.23.66 1.65.24 2.88.12 3.18.765.84 1.23 1.905 1.23 3.225 0 4.605-2.805 5.625-5.475 5.925.435.375.81 1.095.81 2.22 0 1.605-.015 2.895-.015 3.3 0 .315.225.69.825.57A12.02 12.02 0 0 0 24 12c0-6.63-5.37-12-12-12z" />
          </svg>
        </button>

        <svg v-else-if="isBilibili" width="18" height="18" viewBox="0 0 24 24" fill="none" class="shrink-0">
          <path d="M17.813 4.653h.854c1.51.054 2.769.578 3.773 1.574 1.004.995 1.524 2.249 1.56 3.76v7.36c-.036 1.51-.556 2.769-1.56 3.773s-2.262 1.524-3.773 1.56H5.333c-1.51-.036-2.769-.556-3.773-1.56S.036 18.858 0 17.347v-7.36c.036-1.511.556-2.765 1.56-3.76 1.004-.996 2.262-1.52 3.773-1.574h.774l-1.174-1.12a1.234 1.234 0 0 1-.373-.906c0-.356.124-.658.373-.907l.027-.027c.267-.249.573-.373.92-.373.347 0 .653.124.92.373L9.653 4.44c.071.071.134.142.187.213h4.267a.836.836 0 0 1 .16-.213l2.853-2.747c.267-.249.573-.373.92-.373.347 0 .662.151.929.4.267.249.391.551.391.907 0 .355-.124.657-.373.906l-1.174 1.12zM5.333 7.24c-.746.018-1.373.276-1.88.773-.506.498-.769 1.13-.786 1.894v7.52c.017.764.28 1.395.786 1.893.507.498 1.134.756 1.88.773h13.334c.746-.017 1.373-.275 1.88-.773.506-.498.769-1.129.786-1.893v-7.52c-.017-.764-.28-1.396-.786-1.894a2.619 2.619 0 0 0-1.88-.773H5.333zM8 11.107c.373 0 .684.124.933.373.25.249.383.569.4.96v1.173c-.017.391-.15.711-.4.96-.249.25-.56.374-.933.374s-.684-.125-.933-.374c-.25-.249-.383-.569-.4-.96V12.44c.017-.391.15-.711.4-.96.249-.249.56-.373.933-.373zm8 0c.373 0 .684.124.933.373.25.249.383.569.4.96v1.173c-.017.391-.15.711-.4.96-.249.25-.56.374-.933.374s-.684-.125-.933-.374c-.25-.249-.383-.569-.4-.96V12.44c.017-.391.15-.711.4-.96.249-.249.56-.373.933-.373z" fill="#00A1D6" />
        </svg>

        <span v-else class="flex h-[18px] w-[18px] shrink-0 items-center justify-center overflow-hidden rounded">
          <img v-if="weiboImage" :src="weiboImage" alt="" class="h-[18px] w-[18px] object-contain" loading="lazy" @error="onWeiboImageError" />
          <span v-else class="text-[11px] font-semibold text-white/70">{{ weiboIcon.text }}</span>
        </span>

        <span class="flex min-w-0 items-center gap-1.5 text-[13px] font-semibold text-white/80">
          <span class="truncate">{{ headerLabel }}</span>
          <span v-if="period && isGithub" class="shrink-0 rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-medium text-white/60">
            {{ t(`widget.trending.${period}`) }}
          </span>
        </span>
      </div>

      <div class="flex shrink-0 items-center">
        <button
          type="button"
          class="rounded p-1 text-white/65 transition-colors hover:text-white/60 disabled:opacity-50"
          :aria-label="t('widget.trending.refresh')"
          :title="t('widget.trending.refresh')"
          :disabled="state.status === 'loading'"
          @pointerdown.stop
          @click.stop="refreshFromControl"
        >
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" :class="state.status === 'loading' ? 'animate-spin' : ''">
            <path d="M21 12a9 9 0 1 1-6.22-8.56" stroke-linecap="round" />
          </svg>
        </button>
      </div>
    </div>

    <!-- 内容 -->
    <div ref="rowsPane" class="min-h-0 flex-1 touch-pan-y overflow-y-auto overscroll-contain pb-2 no-scrollbar"
      :style="{ '--feed-row-height': `${rowHeight}px` }" :class="isWeibo ? 'px-0.5' : 'px-1.5'" @pointerdown.stop @click.stop>
      <div v-if="state.status === 'loading' && !items.length" class="flex h-full items-center justify-center">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2" class="animate-spin opacity-30">
          <path d="M12 2v4m0 12v4m-7.07-3.93l2.83-2.83m8.48-8.48l2.83-2.83M2 12h4m12 0h4M4.93 4.93l2.83 2.83m8.48 8.48l2.83 2.83" />
        </svg>
      </div>

      <div v-else-if="state.status === 'error'" class="flex h-full flex-col items-center justify-center gap-1 px-2 text-center">
        <span class="line-clamp-2 text-[11px] text-white/80">{{ t('widget.trending.loadFailed') }}</span>
        <button type="button" class="text-[11px] transition-colors" :class="retryClass" @pointerdown.stop @click.stop="refreshFromControl">
          {{ t('common.retry') }}
        </button>
      </div>

      <div v-else-if="!items.length" class="grid h-full place-items-center text-center text-xs text-white/75" role="status">
        {{ t('widget.trending.noRows') }}
      </div>

      <template v-else>
        <!-- 微博：排名 + 标题 + 标签 + 热度 -->
        <template v-if="isWeibo">
          <a
            v-for="(item, index) in visibleRows"
            :key="`${item.title}-${index}`"
            :href="rowHref(item.url)"
            :target="rowHref(item.url) ? '_blank' : undefined"
            :rel="rowHref(item.url) ? 'noopener noreferrer' : undefined"
            :aria-disabled="rowHref(item.url) ? undefined : 'true'"
            :title="item.title"
            class="feed-row flex items-start gap-1 rounded-lg px-1 py-1 transition-colors"
            :class="rowHref(item.url) ? 'cursor-pointer hover:bg-white/[0.06]' : 'cursor-default'"
            @click.stop
          >
            <span
              class="mt-0.5 w-3.5 shrink-0 text-right font-mono text-[11px]"
              :class="(item.rank ?? index + 1) <= 3 ? 'font-bold text-[#E6162D]' : 'text-white/60'"
            >{{ item.rank ?? index + 1 }}</span>
            <div class="min-w-0 flex-1">
              <div class="flex items-center gap-1.5">
                <p class="line-clamp-1 text-[12px] font-medium leading-tight text-white/80">{{ item.title }}</p>
                <span
                  v-if="item.tag"
                  class="shrink-0 rounded px-1 py-0.5 text-[9px] font-bold leading-none"
                  :style="{ color: TAG_COLORS[item.tag] ?? '#888', backgroundColor: `${TAG_COLORS[item.tag] ?? '#888'}20` }"
                >{{ item.tag }}</span>
              </div>
              <span v-if="item.heat !== undefined && item.heat > 0" class="mt-0.5 block text-[10px] text-white/60">
                {{ formatCount(item.heat) }}
              </span>
            </div>
          </a>
        </template>

        <!-- 哔哩哔哩：封面 + 两行标题 + 作者 / 播放 / 时长 -->
        <template v-else-if="isBilibili">
          <a
            v-for="(item, index) in visibleRows"
            :key="`${item.title}-${index}`"
            :href="rowHref(item.url)"
            :target="rowHref(item.url) ? '_blank' : undefined"
            :rel="rowHref(item.url) ? 'noopener noreferrer' : undefined"
            :aria-disabled="rowHref(item.url) ? undefined : 'true'"
            :title="item.title"
            class="feed-row flex items-start gap-2.5 rounded-lg px-2.5 py-1.5 transition-colors"
            :class="rowHref(item.url) ? 'cursor-pointer hover:bg-white/[0.06]' : 'cursor-default'"
            @click.stop
          >
            <div v-if="item.coverUrl" class="mt-0.5 h-[45px] w-[72px] shrink-0 overflow-hidden rounded-md bg-white/5">
              <img :src="item.coverUrl" alt="" class="h-full w-full object-cover" loading="lazy" referrerpolicy="no-referrer" />
            </div>
            <div class="min-w-0 flex-1">
              <p class="line-clamp-2 text-[12px] font-medium leading-tight text-white/80">{{ item.title }}</p>
              <div class="mt-1 flex items-center gap-2.5">
                <span v-if="item.creator" class="truncate text-[10px] text-white/65">{{ item.creator }}</span>
                <span v-if="item.views !== undefined" class="flex shrink-0 items-center gap-0.5 whitespace-nowrap text-[10px] text-white/60">
                  <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="5 3 19 12 5 21 5 3" /></svg>
                  {{ t('widget.trending.views', { count: formatCount(item.views) }) }}
                </span>
                <span v-if="item.durationSeconds !== undefined" class="shrink-0 whitespace-nowrap text-[10px] text-white/60">
                  {{ formatDuration(item.durationSeconds) }}
                </span>
              </div>
            </div>
          </a>
        </template>

        <!-- GitHub：仓库 + 描述 + 语言 / 星标 / 今日 -->
        <template v-else>
          <a
            v-for="(item, index) in visibleRows"
            :key="`${item.title}-${index}`"
            :href="rowHref(item.url)"
            :target="rowHref(item.url) ? '_blank' : undefined"
            :rel="rowHref(item.url) ? 'noopener noreferrer' : undefined"
            :aria-disabled="rowHref(item.url) ? undefined : 'true'"
            :title="item.title"
            class="feed-row block rounded-lg px-2.5 py-1.5 transition-colors"
            :class="rowHref(item.url) ? 'cursor-pointer hover:bg-white/[0.06]' : 'cursor-default'"
            @click.stop
          >
            <div class="flex items-center gap-1.5">
              <span class="truncate text-[12px] font-medium text-white/80 transition-colors hover:text-[var(--accent)]">{{ item.title }}</span>
            </div>
            <p v-if="item.description" class="mt-0.5 line-clamp-1 text-[11px] leading-tight text-white/70">{{ item.description }}</p>
            <div class="mt-0.5 flex flex-nowrap items-center gap-3 overflow-hidden">
              <span v-if="item.language" class="flex shrink-0 items-center gap-1 whitespace-nowrap text-[10px] text-white/65">
                <span class="h-2 w-2 shrink-0 rounded-full" :style="{ backgroundColor: LANGUAGE_COLORS[item.language] ?? '#888' }" />
                {{ item.language }}
              </span>
              <span v-if="item.stars !== undefined" class="flex shrink-0 items-center gap-0.5 whitespace-nowrap text-[10px] text-white/65">
                <StudioIcon name="star" variant="line" :size="10" />{{ formatCount(item.stars) }}
              </span>
              <span v-if="item.gainedStars !== undefined && item.gainedStars > 0" class="shrink-0 whitespace-nowrap text-[10px] text-[var(--accent)]/60">
                +{{ formatCount(item.gainedStars) }}
              </span>
            </div>
          </a>
        </template>
      </template>
    </div>
  </div>
</template>


<style scoped>
.feed-row {
  block-size: var(--feed-row-height);
  overflow: hidden;
}
</style>
