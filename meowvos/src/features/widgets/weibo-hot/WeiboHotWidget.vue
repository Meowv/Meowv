<script setup lang="ts">
import { UiIcon } from '@/shared/icons';
import { intlLocale } from '@/i18n';
import { computed, ref, shallowRef, onMounted, onUnmounted } from 'vue';
import { isAllowedLinkUrl } from '@/shared/urlPolicy';
import type { WidgetSize } from '@/domain/desktop';
import { getFaviconBaseUrl } from '@/shared/site-icons/icons';
import { loadWeiboHot } from './loadWeiboHot';
import { useRemoteData } from '@/shared/composables/useRemoteData';
import type { WeiboHotPayload } from '@/core/api/types';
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
  previewData?: WeiboHotPayload;
  t: (key: string, params?: Record<string, string | number>) => string;
}>();

const MAX_STALE_MS = 3 * 60 * 60 * 1000;
/** 手动刷新至少转一圈的时间，避免请求过快时点击没有任何可见反馈。 */
const MIN_SPIN_MS = 600;
let lastFeed: WeiboHotPayload | undefined;

const { state, refresh } = props.previewData
  ? {
      state: shallowRef({ status: 'ready' as const, data: { feed: props.previewData } }),
      refresh: () => {},
    }
  : useRemoteData(async (signal) => {
      try {
        const result = await loadWeiboHot(signal);
        if (!signal.aborted) lastFeed = result;
        return { feed: result };
      } catch (error) {
        if (signal.aborted) throw error;
        if (lastFeed && Date.now() - lastFeed.updatedAt < MAX_STALE_MS) {
          lastFeed = { ...lastFeed, stale: true };
          return { feed: lastFeed };
        }
        throw new Error(props.t('widget.weiboHot.unavailable'));
      }
    });

let timer: ReturnType<typeof setInterval>;
onMounted(() => {
  if (props.previewData) return;
  window.addEventListener('online', refresh);
  timer = setInterval(refresh, 30 * 60 * 1000);
});
onUnmounted(() => {
  clearTimeout(spinTimer);
  if (props.previewData) return;
  window.removeEventListener('online', refresh);
  clearInterval(timer);
});

const feed = computed(() => {
  const current = state.value;
  if (current.status === 'ready') return current.data.feed;
  if (current.status === 'loading' && lastFeed && Date.now() - lastFeed.updatedAt < MAX_STALE_MS) {
    return lastFeed;
  }
  return null;
});
const items = computed(() => feed.value?.items ?? []);

/**
 * 不用 `<a href>`：浏览器会在左下角预告目标 URL，网页无法关闭该 UI。
 * 改为手动打开，保留中键与 Enter/Space，代价是没有原生右键菜单。
 */
function rowUrl(url?: string): string | undefined {
  return isAllowedLinkUrl(url) ? url : undefined;
}

function openRow(url?: string): void {
  if (!isAllowedLinkUrl(url)) return;
  window.open(url, '_blank', 'noopener,noreferrer');
}

/** 中键走 `auxclick`，左键仍由 `click` 处理。 */
function onRowAuxClick(url: string | undefined, event: MouseEvent): void {
  if (event.button === 1) openRow(url);
}

function onRowKeydown(url: string | undefined, event: KeyboardEvent): void {
  if (event.key !== 'Enter' && event.key !== ' ') return;
  event.preventDefault();
  // 只拦截已消费的按键，Esc 等其他快捷键仍交给桌面外壳。
  event.stopPropagation();
  openRow(url);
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
  () => `${props.label} · ${props.t('widget.weiboHot.loadFailed')}`,
);

const manualSpin = ref(false);
let spinTimer: ReturnType<typeof setTimeout>;
const spinning = computed(() => manualSpin.value || state.value.status === 'loading');

function onRefreshClick(): void {
  if (props.previewData) return;
  manualSpin.value = true;
  clearTimeout(spinTimer);
  spinTimer = setTimeout(() => {
    manualSpin.value = false;
  }, MIN_SPIN_MS);
  refreshFromControl();
}

const tagKeys: Record<string, string> = {
  热: 'hot',
  沸: 'trending',
  新: 'new',
  爆: 'viral',
  暖: 'heartwarming',
};
const TAG_COLORS: Record<string, string> = {
  热: 'var(--meowv-os-warning)',
  沸: 'var(--meowv-os-danger)',
  爆: 'var(--meowv-os-danger)',
  新: 'var(--meowv-os-info)',
  暖: 'var(--meowv-os-danger)',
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
    data-weibo-card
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
          <span
            v-else
            class="text-(length:--text-micro-size) font-semibold text-[var(--text-secondary)]"
            >{{ weiboIcon.text }}</span
          >
        </span>
        <div class="min-w-0">
          <div class="flex min-w-0 items-center gap-1.5">
            <div
              class="truncate text-(length:--text-control-size) font-semibold leading-[18px] text-[var(--text-secondary)]"
            >
              {{ label }}
            </div>
            <span
              v-if="feed?.stale"
              class="shrink-0 text-[10px] leading-3 text-[var(--text-muted)]"
              >{{ t('widget.weiboHot.stale') }}</span
            >
          </div>
          <p v-if="previewData" class="text-[10px] leading-3 text-[var(--text-secondary)]">
            {{ t('widget.weiboHot.preview') }}
          </p>
        </div>
      </div>

      <button
        v-if="!previewData"
        type="button"
        class="weibo-refresh inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[var(--text-secondary)] transition hover:text-[var(--text)] active:opacity-80 disabled:cursor-default disabled:opacity-100"
        :aria-label="t('widget.weiboHot.refresh')"
        :title="t('widget.weiboHot.refresh')"
        :aria-busy="state.status === 'loading' ? 'true' : undefined"
        :disabled="state.status === 'loading'"
        @pointerdown.stop
        @click.stop="onRefreshClick"
      >
        <UiIcon
          name="refresh"
          :size="14"
          class="shrink-0"
          :class="spinning ? 'animate-spin' : ''"
        />
      </button>
    </div>

    <div
      class="no-scrollbar min-h-0 flex-1 touch-pan-y overflow-y-auto overscroll-contain px-0.5 pb-1.5"
      data-weibo-list
      @pointerdown.stop
      @click.stop
    >
      <div
        v-if="state.status === 'loading' && !items.length"
        class="flex h-full items-center justify-center"
      >
        <UiIcon name="loader" :size="20" class="animate-spin opacity-30" />
      </div>

      <div
        v-else-if="state.status === 'error'"
        class="flex h-full flex-col items-center justify-center gap-1 px-2 text-center"
      >
        <span class="line-clamp-2 text-(length:--text-micro-size) text-[var(--text-secondary)]">{{
          t('widget.weiboHot.loadFailed')
        }}</span>
        <button
          type="button"
          class="text-(length:--text-micro-size) text-[var(--meowv-os-danger)] transition-colors hover:text-[var(--meowv-os-danger)] hover:underline"
          @pointerdown.stop
          @click.stop="onRefreshClick"
        >
          {{ t('common.retry') }}
        </button>
      </div>

      <div
        v-else-if="!items.length"
        class="grid h-full place-items-center text-center text-xs text-[var(--text-secondary)]"
        role="status"
      >
        {{ t('widget.weiboHot.noRows') }}
      </div>

      <div v-else class="weibo-grid" data-weibo-grid>
        <div
          v-for="(item, index) in items"
          :key="`${item.title}-${index}`"
          role="link"
          :tabindex="rowUrl(item.url) ? 0 : undefined"
          :aria-disabled="rowUrl(item.url) ? undefined : 'true'"
          :title="item.title"
          class="grid h-[30px] grid-cols-[16px_minmax(0,1fr)] items-center gap-x-1 rounded-md py-0.5 pl-0.5 pr-1 transition-colors focus-visible:bg-[var(--meowv-os-tile)] focus-visible:outline-none"
          :class="
            rowUrl(item.url) ? 'cursor-pointer hover:bg-[var(--meowv-os-tile)]' : 'cursor-default'
          "
          data-weibo-row
          @click.stop="openRow(item.url)"
          @auxclick.stop="onRowAuxClick(item.url, $event)"
          @keydown="onRowKeydown(item.url, $event)"
        >
          <span
            class="text-right font-mono text-[10px] leading-[16px] tabular-nums"
            :class="
              (item.rank ?? index + 1) <= 3
                ? 'font-bold text-[var(--meowv-os-danger)]'
                : 'text-[var(--text-secondary)]'
            "
          >
            {{ item.rank ?? index + 1 }}
          </span>
          <div class="flex h-[18px] min-w-0 items-center gap-1">
            <p
              class="min-w-0 flex-1 truncate text-(length:--text-caption-size) font-medium leading-[18px] text-[var(--text-secondary)]"
            >
              {{ item.title }}
            </p>
            <span
              v-if="item.tag"
              class="max-w-[2.5rem] shrink-0 truncate rounded px-1 text-[9px] font-bold leading-[14px]"
              :style="{
                color: TAG_COLORS[item.tag] ?? 'var(--text-muted)',
                backgroundColor: 'var(--meowv-os-control)',
              }"
            >
              {{ tagKeys[item.tag] ? t('widget.weiboHot.tag.' + tagKeys[item.tag]) : item.tag }}
            </span>
            <span
              v-if="item.heat !== undefined && item.heat > 0"
              class="weibo-heat shrink-0 text-[9px] leading-[14px] tabular-nums text-[var(--text-muted)]"
            >
              {{ formatCount(item.heat) }}
            </span>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
[data-weibo-card] {
  container-type: inline-size;
}

.weibo-refresh {
  transition:
    opacity 120ms ease,
    color 150ms ease;
}
@media (hover: hover) and (pointer: fine) {
  [data-weibo-card]:not(:hover, :focus-within) .weibo-refresh:not(:disabled) {
    opacity: 0;
    pointer-events: none;
  }
}
@media (prefers-reduced-motion: reduce) {
  .weibo-refresh {
    transition: none;
  }
}

.weibo-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  column-gap: 0.25rem;
  row-gap: 0.125rem;
}

.weibo-heat {
  display: none;
}

@container (max-width: 299px) {
  .weibo-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}

@container (min-width: 420px) {
  .weibo-heat {
    display: inline;
  }
}
</style>
