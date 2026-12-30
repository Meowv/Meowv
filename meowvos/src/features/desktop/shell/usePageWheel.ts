import { onBeforeUnmount, watch, type Ref } from 'vue';
import type { DesktopScrollDirection } from '@/domain/desktop';
import { canScrollY, normalizeWheelDelta, pageExtentOf } from './pageAxis';

/**
 * 滚轮仲裁。
 *
 * 一次连续滚轮手势（burst）只归属一个消费者：页内原生滚动，或桌面翻页。
 * 归属在首个有效事件确定后保持不变——否则触控板惯性会把「滚到底」
 * 直接续成翻页，或者一次惯性连翻多页。
 */

/** 无新事件即视为 burst 结束；惯性尾部仍在同一串里。 */
const BURST_IDLE_MS = 140;
const PAGE_WHEEL_THRESHOLD_PX = 60;

interface PageWheelOptions {
  area: Ref<HTMLElement | null>;
  direction: Readonly<Ref<DesktopScrollDirection>>;
  viewport: Readonly<Ref<{ width: number; height: number }>>;
  blocked: () => boolean;
  /** 当前页的滚动容器；页内还有距离时滚轮归它。 */
  pageElement: () => HTMLElement | null;
  currentPage: () => number;
  totalPages: () => number;
  goToPage: (index: number) => void;
}

type BurstOwner = 'native' | 'page' | 'ignored';

export function usePageWheel(options: PageWheelOptions) {
  let burst: { axis: 'x' | 'y'; owner: BurstOwner; travelled: number; paged: boolean } | null =
    null;
  let idleTimer: ReturnType<typeof setTimeout> | undefined;

  function endBurst(): void {
    burst = null;
    if (idleTimer) clearTimeout(idleTimer);
    idleTimer = undefined;
  }

  function touchBurst(): void {
    if (idleTimer) clearTimeout(idleTimer);
    idleTimer = setTimeout(endBurst, BURST_IDLE_MS);
  }

  /** 指针与当前页之间的嵌套纵向滚动容器；它有能力消费时不得冒泡成翻页。 */
  function nestedScroller(target: EventTarget | null): HTMLElement | null {
    const page = options.pageElement();
    if (!(target instanceof Element)) return null;
    let node: Element | null = target;
    while (node && node !== page) {
      if (node instanceof HTMLElement && node.scrollHeight - node.clientHeight > 1) {
        const { overflowY } = getComputedStyle(node);
        if (overflowY === 'auto' || overflowY === 'scroll') return node;
      }
      node = node.parentElement;
    }
    return null;
  }

  function isEditingTarget(target: EventTarget | null): boolean {
    return (
      target instanceof Element &&
      !!target.closest(
        'input, textarea, select, [contenteditable], [role="textbox"], [data-ignore-page-wheel]',
      )
    );
  }

  function onWheel(event: WheelEvent): void {
    // Ctrl/Meta 是缩放手势，不参与翻页。
    if (event.ctrlKey || event.metaKey || options.blocked()) return;

    const horizontal = options.direction.value === 'horizontal';
    const extent = pageExtentOf(options.viewport.value, options.direction.value);
    const dx = normalizeWheelDelta(event.deltaX, event.deltaMode, extent);
    const dy = normalizeWheelDelta(event.deltaY, event.deltaMode, extent);
    // 横向只认 deltaX；Shift + 纯纵向滚轮是显式替代。
    // 纵向只认 deltaY，普通横向滚轮留给页面自己。
    const shifted = horizontal && event.shiftKey && Math.abs(dx) < 1;
    const primary = shifted ? dy : horizontal ? dx : dy;
    const cross = shifted ? 0 : horizontal ? dy : dx;
    if (!primary || Math.abs(primary) <= Math.abs(cross)) return;
    if (isEditingTarget(event.target)) return;

    const axis = horizontal ? 'x' : 'y';
    if (burst && burst.axis !== axis) endBurst();
    if (!burst) {
      if (nestedScroller(event.target)) {
        burst = { axis, owner: 'ignored', travelled: 0, paged: false };
        touchBurst();
        return;
      }
      const page = options.pageElement();
      // 纵向：页内还有可滚动距离时整串归原生滚动，滚到底也不翻页。
      const native = !horizontal && !!page && canScrollY(page, primary);
      burst = { axis, owner: native ? 'native' : 'page', travelled: 0, paged: false };
    }
    touchBurst();

    if (burst.owner !== 'page') return;
    // 动量尾部继续阻止外层滚动，但同一串手势最多翻一页。
    if (burst.paged) {
      if (event.cancelable) event.preventDefault();
      return;
    }

    const page = options.currentPage();
    const last = options.totalPages() - 1;
    const step = primary > 0 ? 1 : -1;
    // 首尾保持当前页，同时阻止滚动传给浏览器外层。
    if ((step > 0 && page >= last) || (step < 0 && page <= 0)) {
      if (event.cancelable) event.preventDefault();
      return;
    }

    burst.travelled += Math.abs(primary);
    if (event.cancelable) event.preventDefault();
    if (burst.travelled < PAGE_WHEEL_THRESHOLD_PX) return;
    burst.travelled = 0;
    burst.paged = true;
    options.goToPage(page + step);
  }

  watch(
    options.area,
    (element, previous) => {
      previous?.removeEventListener('wheel', onWheel);
      element?.addEventListener('wheel', onWheel, { passive: false });
    },
    { immediate: true, flush: 'post' },
  );

  watch(options.direction, () => endBurst(), { flush: 'sync' });
  watch(options.viewport, () => endBurst(), { flush: 'sync' });

  onBeforeUnmount(() => {
    options.area.value?.removeEventListener('wheel', onWheel);
    endBurst();
  });
}
