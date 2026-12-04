<script setup lang="ts">
import { intlLocale } from '@/i18n'
import { computed, ref, shallowRef, onMounted, onUnmounted } from 'vue'
import { isAllowedLinkUrl } from '@/shared/urlPolicy'
import type { WidgetSize } from '@/domain/desktop'
import { getFaviconBaseUrl } from '@/shared/site-icons/icons'
import { loadTrending } from './loadTrending'
import { useRemoteData } from '@/shared/composables/useRemoteData'
import type { TrendingPayload } from '@/core/api/types'
import { useSiteIcon } from '@/shared/site-icons/useSiteIcon'
import { useWidgetRefreshToast } from '../runtime/useWidgetRefreshToast'

/**
 * 微博热搜卡片：头部节奏（px-2 pt-2.5 pb-1.5、18px 站点图标 + 13px 半粗标签、12px 刷新图标）
 * 与榜单行密度沿用参考实现。
 */

const props = defineProps<{
  size: WidgetSize
  label: string
  language: string
  previewData?: TrendingPayload
  t: (key: string, params?: Record<string, string | number>) => string
}>()

const MAX_STALE_MS = 3 * 60 * 60 * 1000
let lastFeed: TrendingPayload | undefined

const { state, refresh } = props.previewData
  ? { state: shallowRef({ status: 'ready' as const, data: props.previewData }), refresh: () => {} }
  : useRemoteData(
  async (signal) => {
    try {
      const result = await loadTrending(signal)
      if (!signal.aborted) lastFeed = result
      return result
    } catch (error) {
      if (signal.aborted) throw error
      if (lastFeed && lastFeed.items.length > 0 && Date.now() - lastFeed.updatedAt < MAX_STALE_MS) {
        return { ...lastFeed, stale: true }
      }
      throw new Error(props.t('widget.trending.unavailable'))
    }
  },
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
  if ((current.status === 'loading' || current.status === 'empty') && lastFeed &&
    Date.now() - lastFeed.updatedAt < MAX_STALE_MS) return lastFeed
  return null
})
const items = computed(() => feed.value?.items ?? [])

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

const refreshFromControl = useWidgetRefreshToast(() => state.value, refresh, () =>
  `${props.label} · ${props.t('widget.trending.loadFailed')}`,
)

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
const maxRows = computed(() => {
  const bySize = props.size === 'tall' || props.size === 'xlarge' ? 6 : 3
  return rowsHeight.value ? Math.min(bySize, Math.floor(rowsHeight.value / 34)) : bySize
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
    <!-- 头部：站点图标 + 标签 + 刷新 -->
    <div class="flex shrink-0 items-center justify-between px-2 pt-2.5 pb-1.5">
      <div class="flex min-w-0 items-center gap-2">
        <span class="flex h-[18px] w-[18px] shrink-0 items-center justify-center overflow-hidden rounded">
          <img v-if="weiboImage" :src="weiboImage" alt="" class="h-[18px] w-[18px] object-contain" loading="lazy" @error="onWeiboImageError" />
          <span v-else class="text-[11px] font-semibold text-white/70">{{ weiboIcon.text }}</span>
        </span>
        <span class="flex min-w-0 items-center gap-1.5 text-[13px] font-semibold text-white/80">
          <span class="truncate">{{ label }}</span>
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
    <div ref="rowsPane" class="min-h-0 flex-1 touch-pan-y overflow-y-auto overscroll-contain px-0.5 pb-2 no-scrollbar"
      style="--feed-row-height: 34px" @pointerdown.stop @click.stop>
      <div v-if="state.status === 'loading' && !items.length" class="flex h-full items-center justify-center">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2" class="animate-spin opacity-30">
          <path d="M12 2v4m0 12v4m-7.07-3.93l2.83-2.83m8.48-8.48l2.83-2.83M2 12h4m12 0h4M4.93 4.93l2.83 2.83m8.48 8.48l2.83 2.83" />
        </svg>
      </div>

      <div v-else-if="state.status === 'error'" class="flex h-full flex-col items-center justify-center gap-1 px-2 text-center">
        <span class="line-clamp-2 text-[11px] text-white/80">{{ t('widget.trending.loadFailed') }}</span>
        <button type="button"
          class="text-[11px] text-[#E6162D]/70 transition-colors hover:text-[#E6162D]"
          @pointerdown.stop @click.stop="refreshFromControl">
          {{ t('common.retry') }}
        </button>
      </div>

      <div v-else-if="!items.length" class="grid h-full place-items-center text-center text-xs text-white/75" role="status">
        {{ t('widget.trending.noRows') }}
      </div>

      <template v-else>
        <!-- 排名 + 标题 + 标签 + 热度 -->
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
    </div>
  </div>
</template>


<style scoped>
.feed-row {
  block-size: var(--feed-row-height);
  overflow: hidden;
}
</style>
