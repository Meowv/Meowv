<script setup lang="ts">
import { intlLocale } from '@/i18n';
import { computed, shallowRef, onMounted, onUnmounted } from 'vue';
import { isAllowedLinkUrl } from '@/shared/urlPolicy';
import type { WidgetSize } from '@/domain/desktop';
import { getFaviconBaseUrl } from '@/shared/site-icons/icons';
import { loadTrending } from './loadTrending';
import { useRemoteData } from '@/shared/composables/useRemoteData';
import type { TrendingPayload } from '@/core/api/types';
import { useSiteIcon } from '@/shared/site-icons/useSiteIcon';
import { useWidgetRefreshToast } from '../runtime/useWidgetRefreshToast';

/**
 * 微博热搜卡片：18px 站点图标 + 13px 标签 + 纯图标刷新按钮，榜单默认展示全部条目。
 * 条目使用双列紧凑网格；窄卡片自动回落单列，序号与标题共用 18px 行高。
 */
const props = defineProps<{
  size: WidgetSize;
  label: string;
  language: string;
  previewData?: TrendingPayload;
  t: (key: string, params?: Record<string, string | number>) => string;
}>();

const MAX_STALE_MS = 3 * 60 * 60 * 1000;
let lastFeed: TrendingPayload | undefined;

const { state, refresh } = props.previewData
  ? { state: shallowRef({ status: 'ready' as const, data: props.previewData }), refresh: () => {} }
  : useRemoteData(async (signal) => {
      try {
        const result = await loadTrending(signal);
        if (!signal.aborted) lastFeed = result;
        return result;
      } catch (error) {
        if (signal.aborted) throw error;
        if (
          lastFeed &&
          lastFeed.items.length > 0 &&
          Date.now() - lastFeed.updatedAt < MAX_STALE_MS
        ) {
          return { ...lastFeed, stale: true };
        }
        throw new Error(props.t('widget.trending.unavailable'));
      }
    });

let timer: ReturnType<typeof setInterval>;
onMounted(() => {
  if (props.previewData) return;
  window.addEventListener('online', refresh);
  timer = setInterval(refresh, 30 * 60 * 1000);
});
onUnmounted(() => {
  if (props.previewData) return;
  window.removeEventListener('online', refresh);
  clearInterval(timer);
});

const feed = computed(() => {
  const current = state.value;
  if (current.status === 'ready') return current.data;
  if (
    (current.status === 'loading' || current.status === 'empty') &&
    lastFeed &&
    Date.now() - lastFeed.updatedAt < MAX_STALE_MS
  ) {
    return lastFeed;
  }
  return null;
});
const items = computed(() => feed.value?.items ?? []);

/** 使用原生 `<a href>` 以保留中键、右键菜单与修饰键点击行为。 */
function rowHref(url?: string): string | undefined {
  return isAllowedLinkUrl(url) ? url : undefined;
}

/** 参照参考实现的格式：1.2k / 1.2万，不用 Intl 的大写 K。 */
const countFormat = computed(
  () =>
    new Intl.NumberFormat(intlLocale(props.language), {
      notation: 'compact',
      maximumFractionDigits: 1,
    }),
);
function formatCount(n: number): string {
  return countFormat.value.format(n);
}

const refreshFromControl = useWidgetRefreshToast(
  () => state.value,
  refresh,
  () => `${props.label} · ${props.t('widget.trending.loadFailed')}`,
);

const TAG_COLORS: Record<string, string> = {
  热: '#FF8C00',
  沸: '#FF4500',
  爆: '#FF0000',
  新: '#1890FF',
  暖: '#FF69B4',
};

/** favicon 代理前缀仅在 bootstrap 后存在；组件测试可能在此之前挂载。 */
function faviconBase(): string {
  if (props.previewData) return '';
  try {
    return getFaviconBaseUrl();
  } catch {
    return '';
  }
}

const {
  icon: weiboIcon,
  imageSrc: weiboImage,
  onImageError: onWeiboImageError,
} = useSiteIcon(() => ({ type: 'link', title: 'Weibo', url: 'https://weibo.com' }), faviconBase);
</script>

<template>
  <div
    class="flex h-full w-full select-none flex-col overflow-hidden"
    data-trending-card
    :data-size="size"
  >
    <div class="flex shrink-0 items-center justify-between gap-2 px-2.5 pb-1 pt-2">
      <div class="flex min-w-0 items-center gap-2">
        <span
          class="flex h-[18px] w-[18px] shrink-0 items-center justify-center overflow-hidden rounded"
        >
          <img
            v-if="weiboImage"
            :src="weiboImage"
            alt=""
            class="h-[18px] w-[18px] object-contain"
            loading="lazy"
            @error="onWeiboImageError"
          />
          <span v-else class="text-[11px] font-semibold text-white/70">{{ weiboIcon.text }}</span>
        </span>
        <span class="min-w-0 truncate text-[13px] font-semibold leading-[18px] text-white/80">
          {{ label }}
        </span>
      </div>

      <button
        type="button"
        class="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-white/60 transition hover:text-white active:opacity-80 focus-visible:outline focus-visible:outline-1 focus-visible:outline-white/40 disabled:cursor-default disabled:opacity-100"
        :aria-label="t('widget.trending.refresh')"
        :title="t('widget.trending.refresh')"
        :aria-busy="state.status === 'loading' ? 'true' : undefined"
        :disabled="state.status === 'loading'"
        @pointerdown.stop
        @click.stop="refreshFromControl"
      >
        <svg
          width="12"
          height="12"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          class="shrink-0"
          :class="state.status === 'loading' ? 'animate-spin' : ''"
        >
          <path d="M21 12a9 9 0 1 1-6.22-8.56" stroke-linecap="round" />
        </svg>
      </button>
    </div>

    <div
      class="no-scrollbar min-h-0 flex-1 touch-pan-y overflow-y-auto overscroll-contain px-0.5 pb-1.5"
      data-trending-list
      @pointerdown.stop
      @click.stop
    >
      <div
        v-if="state.status === 'loading' && !items.length"
        class="flex h-full items-center justify-center"
      >
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="white"
          stroke-width="2"
          class="animate-spin opacity-30"
        >
          <path
            d="M12 2v4m0 12v4m-7.07-3.93l2.83-2.83m8.48-8.48l2.83-2.83M2 12h4m12 0h4M4.93 4.93l2.83-2.83m8.48 8.48l2.83 2.83"
          />
        </svg>
      </div>

      <div
        v-else-if="state.status === 'error'"
        class="flex h-full flex-col items-center justify-center gap-1 px-2 text-center"
      >
        <span class="line-clamp-2 text-[11px] text-white/80">{{
          t('widget.trending.loadFailed')
        }}</span>
        <button
          type="button"
          class="text-[11px] text-[#E6162D]/70 transition-colors hover:text-[#E6162D]"
          @pointerdown.stop
          @click.stop="refreshFromControl"
        >
          {{ t('common.retry') }}
        </button>
      </div>

      <div
        v-else-if="!items.length"
        class="grid h-full place-items-center text-center text-xs text-white/75"
        role="status"
      >
        {{ t('widget.trending.noRows') }}
      </div>

      <div v-else class="trending-grid" data-trending-grid>
        <a
          v-for="(item, index) in items"
          :key="`${item.title}-${index}`"
          :href="rowHref(item.url)"
          :target="rowHref(item.url) ? '_blank' : undefined"
          :rel="rowHref(item.url) ? 'noopener noreferrer' : undefined"
          :aria-disabled="rowHref(item.url) ? undefined : 'true'"
          :title="item.title"
          class="grid h-[30px] grid-cols-[16px_minmax(0,1fr)] items-center gap-x-1 rounded-md py-0.5 pl-0.5 pr-1 transition-colors"
          :class="rowHref(item.url) ? 'cursor-pointer hover:bg-white/[0.06]' : 'cursor-default'"
          data-trending-row
          @click.stop
        >
          <span
            class="text-right font-mono text-[10px] leading-[16px] tabular-nums"
            :class="(item.rank ?? index + 1) <= 3 ? 'font-bold text-[#E6162D]' : 'text-white/60'"
          >
            {{ item.rank ?? index + 1 }}
          </span>
          <div class="flex h-[18px] min-w-0 items-center gap-1">
            <p class="min-w-0 flex-1 truncate text-[12px] font-medium leading-[18px] text-white/80">
              {{ item.title }}
            </p>
            <span
              v-if="item.tag"
              class="max-w-[2.5rem] shrink-0 truncate rounded px-1 text-[9px] font-bold leading-[14px]"
              :style="{
                color: TAG_COLORS[item.tag] ?? '#888',
                backgroundColor: `${TAG_COLORS[item.tag] ?? '#888'}20`,
              }"
            >
              {{ item.tag }}
            </span>
            <span
              v-if="item.heat !== undefined && item.heat > 0"
              class="trending-heat shrink-0 text-[9px] leading-[14px] tabular-nums text-white/40"
            >
              {{ formatCount(item.heat) }}
            </span>
          </div>
        </a>
      </div>
    </div>
  </div>
</template>

<style scoped>
[data-trending-card] {
  container-type: inline-size;
}

.trending-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  column-gap: 0.25rem;
  row-gap: 0.125rem;
}

.trending-heat {
  display: none;
}

@container (max-width: 299px) {
  .trending-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}

@container (min-width: 420px) {
  .trending-heat {
    display: inline;
  }
}
</style>
