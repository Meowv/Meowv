<script setup lang="ts">
import { computed, onMounted, onUnmounted } from 'vue'
import { isAllowedLinkUrl } from '../utils/urlPolicy'
import type { GithubTrendingWidgetConfig } from '@/types/desktop'
import { getFaviconBaseUrl, loadTrending, useRemoteData, type TrendingKind, type TrendingPayload } from '@/features/providers'
import { useSiteIcon } from '@/features/providers/useSiteIcon'

/**
 * Trending feeds: GitHub, Weibo, Bilibili and BBC.
 *
 * Header rhythm (`px-3 pt-2.5 pb-1.5`, 18px brand mark + 13px semibold label, 12px refresh glyph),
 * row density and per-feed meta line are transcribed from the reference widgets.
 */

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

const isGithub = computed(() => props.kind === 'githubTrending')
const isWeibo = computed(() => props.kind === 'weiboHot')
const isBilibili = computed(() => props.kind === 'bilibiliHot')
const isBbc = computed(() => props.kind === 'bbcNews')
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

/** The favicon proxy prefix only exists after bootstrap; a widget test may mount before that. */
function faviconBase(): string {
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
</script>

<template>
  <div class="flex h-full w-full select-none flex-col overflow-hidden">
    <!-- Header: brand mark + label + (GitHub period badge) + refresh -->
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

        <a
          v-else-if="isBbc"
          href="https://www.bbc.com/news"
          target="_blank"
          rel="noopener noreferrer"
          class="flex min-w-0 items-center gap-2 text-[13px] font-semibold text-white/80 hover:text-white"
          @pointerdown.stop
          @click.stop
        >
          <img
            v-if="feed?.feedImageUrl"
            :src="feed.feedImageUrl"
            class="h-[18px] w-9 shrink-0 object-contain"
            alt=""
            referrerpolicy="no-referrer"
          />
          <svg v-else width="18" height="18" viewBox="0 0 24 24" fill="none" class="shrink-0">
            <rect x="1" y="4" width="22" height="16" rx="2" fill="#BB1919" />
            <text x="12" y="15" text-anchor="middle" font-size="8" font-weight="bold" fill="white" font-family="Arial,sans-serif">BBC</text>
          </svg>
          <span class="truncate">BBC News</span>
        </a>

        <svg v-else-if="isBilibili" width="18" height="18" viewBox="0 0 24 24" fill="none" class="shrink-0">
          <path d="M17.813 4.653h.854c1.51.054 2.769.578 3.773 1.574 1.004.995 1.524 2.249 1.56 3.76v7.36c-.036 1.51-.556 2.769-1.56 3.773s-2.262 1.524-3.773 1.56H5.333c-1.51-.036-2.769-.556-3.773-1.56S.036 18.858 0 17.347v-7.36c.036-1.511.556-2.765 1.56-3.76 1.004-.996 2.262-1.52 3.773-1.574h.774l-1.174-1.12a1.234 1.234 0 0 1-.373-.906c0-.356.124-.658.373-.907l.027-.027c.267-.249.573-.373.92-.373.347 0 .653.124.92.373L9.653 4.44c.071.071.134.142.187.213h4.267a.836.836 0 0 1 .16-.213l2.853-2.747c.267-.249.573-.373.92-.373.347 0 .662.151.929.4.267.249.391.551.391.907 0 .355-.124.657-.373.906l-1.174 1.12zM5.333 7.24c-.746.018-1.373.276-1.88.773-.506.498-.769 1.13-.786 1.894v7.52c.017.764.28 1.395.786 1.893.507.498 1.134.756 1.88.773h13.334c.746-.017 1.373-.275 1.88-.773.506-.498.769-1.129.786-1.893v-7.52c-.017-.764-.28-1.396-.786-1.894a2.619 2.619 0 0 0-1.88-.773H5.333zM8 11.107c.373 0 .684.124.933.373.25.249.383.569.4.96v1.173c-.017.391-.15.711-.4.96-.249.25-.56.374-.933.374s-.684-.125-.933-.374c-.25-.249-.383-.569-.4-.96V12.44c.017-.391.15-.711.4-.96.249-.249.56-.373.933-.373zm8 0c.373 0 .684.124.933.373.25.249.383.569.4.96v1.173c-.017.391-.15.711-.4.96-.249.25-.56.374-.933.374s-.684-.125-.933-.374c-.25-.249-.383-.569-.4-.96V12.44c.017-.391.15-.711.4-.96.249-.249.56-.373.933-.373z" fill="#00A1D6" />
        </svg>

        <span v-else class="flex h-[18px] w-[18px] shrink-0 items-center justify-center overflow-hidden rounded">
          <img v-if="weiboImage" :src="weiboImage" alt="" class="h-[18px] w-[18px] object-contain" loading="lazy" @error="onWeiboImageError" />
          <span v-else class="text-[11px] font-semibold text-white/70">{{ weiboIcon.text }}</span>
        </span>

        <span v-if="!isBbc" class="flex min-w-0 items-center gap-1.5 text-[13px] font-semibold text-white/80">
          <span class="truncate">{{ headerLabel }}</span>
          <span v-if="period && isGithub" class="shrink-0 rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-medium text-white/60">
            {{ t(`widget.trending.${period}`) }}
          </span>
        </span>
      </div>

      <div class="flex shrink-0 items-center gap-1">
        <span v-if="feed?.stale" class="text-[9px] text-amber-200" :title="updatedText">
          {{ t('widget.trending.stale') }}
        </span>
        <button
          type="button"
          class="rounded p-1 text-white/30 transition-colors hover:text-white/60 disabled:opacity-50"
          :aria-label="t('widget.trending.refresh')"
          :title="t('widget.trending.refresh')"
          :disabled="state.status === 'loading'"
          @pointerdown.stop
          @click.stop="refresh"
        >
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" :class="state.status === 'loading' ? 'animate-spin' : ''">
            <path d="M21 12a9 9 0 1 1-6.22-8.56" stroke-linecap="round" />
          </svg>
        </button>
      </div>
    </div>

    <!-- Content -->
    <div class="min-h-0 flex-1 touch-pan-y overflow-y-auto overscroll-contain pb-2 no-scrollbar" :class="isWeibo ? 'px-0.5' : 'px-1.5'" @pointerdown.stop @click.stop>
      <div v-if="state.status === 'loading' && !items.length" class="flex h-full items-center justify-center">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2" class="animate-spin opacity-30">
          <path d="M12 2v4m0 12v4m-7.07-3.93l2.83-2.83m8.48-8.48l2.83-2.83M2 12h4m12 0h4M4.93 4.93l2.83 2.83m8.48 8.48l2.83 2.83" />
        </svg>
      </div>

      <div v-else-if="state.status === 'error'" class="flex h-full flex-col items-center justify-center gap-2 text-center">
        <span role="status" class="text-[12px] text-white/30">{{ state.message }}</span>
        <button type="button" class="text-[11px] text-[#72d565]/70 transition-colors hover:text-[#72d565]" @pointerdown.stop @click.stop="refresh">
          {{ t('common.retry') }}
        </button>
      </div>

      <div v-else-if="!items.length" class="flex h-full items-center justify-center">
        <span class="text-[12px] text-white/30">{{ t('widget.empty') }}</span>
      </div>

      <template v-else>
        <!-- Weibo: rank + title + tag + heat -->
        <template v-if="isWeibo">
          <a
            v-for="(item, index) in items"
            :key="`${item.title}-${index}`"
            :href="rowHref(item.url)"
            :target="rowHref(item.url) ? '_blank' : undefined"
            :rel="rowHref(item.url) ? 'noopener noreferrer' : undefined"
            :aria-disabled="rowHref(item.url) ? undefined : 'true'"
            :title="item.title"
            class="flex items-start gap-1 rounded-lg px-1 py-1.5 transition-colors"
            :class="rowHref(item.url) ? 'cursor-pointer hover:bg-white/[0.06]' : 'cursor-default'"
            @click.stop
          >
            <span
              class="mt-0.5 w-3.5 shrink-0 text-right font-mono text-[11px]"
              :class="(item.rank ?? index + 1) <= 3 ? 'font-bold text-[#E6162D]' : 'text-white/25'"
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
              <span v-if="item.heat !== undefined && item.heat > 0" class="mt-0.5 block text-[10px] text-white/25">
                {{ countFormatter.format(item.heat) }}
              </span>
            </div>
          </a>
        </template>

        <!-- Bilibili: cover + two-line title + creator / plays / duration -->
        <template v-else-if="isBilibili">
          <a
            v-for="(item, index) in items"
            :key="`${item.title}-${index}`"
            :href="rowHref(item.url)"
            :target="rowHref(item.url) ? '_blank' : undefined"
            :rel="rowHref(item.url) ? 'noopener noreferrer' : undefined"
            :aria-disabled="rowHref(item.url) ? undefined : 'true'"
            :title="item.title"
            class="flex items-start gap-2.5 rounded-lg px-2.5 py-1.5 transition-colors"
            :class="rowHref(item.url) ? 'cursor-pointer hover:bg-white/[0.06]' : 'cursor-default'"
            @click.stop
          >
            <div v-if="item.coverUrl" class="mt-0.5 h-[45px] w-[72px] shrink-0 overflow-hidden rounded-md bg-white/5">
              <img :src="item.coverUrl" alt="" class="h-full w-full object-cover" loading="lazy" referrerpolicy="no-referrer" />
            </div>
            <div class="min-w-0 flex-1">
              <p class="line-clamp-2 text-[12px] font-medium leading-tight text-white/80">{{ item.title }}</p>
              <div class="mt-1 flex items-center gap-2.5">
                <span v-if="item.creator" class="truncate text-[10px] text-white/30">{{ item.creator }}</span>
                <span v-if="item.views !== undefined" class="flex shrink-0 items-center gap-0.5 whitespace-nowrap text-[10px] text-white/25">
                  <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="5 3 19 12 5 21 5 3" /></svg>
                  {{ t('widget.trending.views', { count: countFormatter.format(item.views) }) }}
                </span>
                <span v-if="item.durationSeconds !== undefined" class="shrink-0 whitespace-nowrap text-[10px] text-white/25">
                  {{ formatDuration(item.durationSeconds) }}
                </span>
              </div>
            </div>
          </a>
        </template>

        <!-- BBC: headline + summary -->
        <template v-else-if="isBbc">
          <a
            v-for="(item, index) in items"
            :key="`${item.title}-${index}`"
            :href="rowHref(item.url)"
            :target="rowHref(item.url) ? '_blank' : undefined"
            :rel="rowHref(item.url) ? 'noopener noreferrer' : undefined"
            :aria-disabled="rowHref(item.url) ? undefined : 'true'"
            :title="item.title"
            class="block rounded-lg px-2.5 py-1.5 transition-colors"
            :class="rowHref(item.url) ? 'cursor-pointer hover:bg-white/[0.06]' : 'cursor-default'"
            @click.stop
          >
            <p class="line-clamp-2 text-[12px] font-medium leading-tight text-white/80">{{ item.title }}</p>
            <p v-if="item.description" class="mt-0.5 line-clamp-1 text-[10px] leading-tight text-white/30">{{ item.description }}</p>
          </a>
        </template>

        <!-- GitHub: repo + description + language / stars / today -->
        <template v-else>
          <a
            v-for="(item, index) in items"
            :key="`${item.title}-${index}`"
            :href="rowHref(item.url)"
            :target="rowHref(item.url) ? '_blank' : undefined"
            :rel="rowHref(item.url) ? 'noopener noreferrer' : undefined"
            :aria-disabled="rowHref(item.url) ? undefined : 'true'"
            :title="item.title"
            class="block rounded-lg px-2.5 py-1.5 transition-colors"
            :class="rowHref(item.url) ? 'cursor-pointer hover:bg-white/[0.06]' : 'cursor-default'"
            @click.stop
          >
            <div class="flex items-center gap-1.5">
              <span class="truncate text-[12px] font-medium text-white/80 transition-colors hover:text-[#72d565]">{{ item.title }}</span>
            </div>
            <p v-if="item.description" class="mt-0.5 line-clamp-1 text-[11px] leading-tight text-white/35">{{ item.description }}</p>
            <div class="mt-0.5 flex flex-nowrap items-center gap-3 overflow-hidden">
              <span v-if="item.language" class="flex shrink-0 items-center gap-1 whitespace-nowrap text-[10px] text-white/30">
                <span class="h-2 w-2 shrink-0 rounded-full" :style="{ backgroundColor: LANGUAGE_COLORS[item.language] ?? '#888' }" />
                {{ item.language }}
              </span>
              <span v-if="item.stars !== undefined" class="shrink-0 whitespace-nowrap text-[10px] text-white/30">★ {{ countFormatter.format(item.stars) }}</span>
              <span v-if="item.gainedStars !== undefined && item.gainedStars > 0" class="shrink-0 whitespace-nowrap text-[10px] text-[#72d565]/60">
                +{{ countFormatter.format(item.gainedStars) }}
              </span>
            </div>
          </a>
        </template>
      </template>
    </div>
  </div>
</template>
