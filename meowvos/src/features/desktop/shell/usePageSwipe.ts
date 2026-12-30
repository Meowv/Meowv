import { computed, onBeforeUnmount, onMounted, ref, watch, type Ref } from 'vue';
import type { DesktopScrollDirection } from '@/domain/desktop';
import type { useDesktopStore } from '../stores/desktop';
import { axisDelta, pageExtentOf } from './pageAxis';

/** 指针起点落在这些元素上时不启动翻页，避免与控件、输入和拖拽抢事件。 */
const INTERACTIVE_SELECTOR =
  '[data-item-id], a, button, input, textarea, select, [contenteditable], [role="textbox"]';

interface PageSwipeOptions {
  direction: Readonly<Ref<DesktopScrollDirection>>;
  /** 真正裁剪轨道的分页视口，不是 `window.innerHeight`。 */
  viewport: Readonly<Ref<{ width: number; height: number }>>;
  blocked: () => boolean;
  /** 当前页仍可纵向滚动时，指针拖动让位给页内滚动。 */
  pageScrollable: () => boolean;
}

export function usePageSwipe(
  store: ReturnType<typeof useDesktopStore>,
  { direction, viewport, blocked, pageScrollable }: PageSwipeOptions,
) {
  const dragOffset = ref(0);
  const trackAnimated = ref(false);
  const reducedMotion = ref(false);

  const horizontal = computed(() => direction.value === 'horizontal');
  const pageExtent = computed(() => pageExtentOf(viewport.value, direction.value));

  const trackStyle = computed(() => {
    const { width, height } = viewport.value;
    const count = store.visiblePages.length;
    const offset = dragOffset.value - store.currentPage * pageExtent.value;
    return {
      width: `${horizontal.value ? width * count : width}px`,
      height: `${horizontal.value ? height : height * count}px`,
      transform: horizontal.value
        ? `translate3d(${offset}px, 0, 0)`
        : `translate3d(0, ${offset}px, 0)`,
      transition:
        trackAnimated.value && !reducedMotion.value
          ? 'transform 0.4s cubic-bezier(0.25, 1, 0.5, 1)'
          : 'none',
    };
  });

  const pageStyle = computed(() => ({
    width: `${viewport.value.width}px`,
    height: `${viewport.value.height}px`,
  }));

  const SWIPE_DIRECTION_LOCK_PX = 8;
  const MOUSE_SWIPE_DISTANCE_PX = 24;
  const SWIPE_FLICK_MIN_PX = 16;
  const SWIPE_FLICK_SPEED = 0.18;
  const EDGE_DAMPING = 0.3;

  let suppressClick = false;
  let swipe: {
    pointerId: number;
    startX: number;
    startY: number;
    startTime: number;
    axisAccepted: boolean | null;
  } | null = null;
  let captureTarget: HTMLElement | null = null;
  let capturePointerId: number | null = null;

  function releaseCapture(): void {
    if (
      captureTarget &&
      capturePointerId !== null &&
      typeof captureTarget.releasePointerCapture === 'function'
    ) {
      try {
        captureTarget.releasePointerCapture(capturePointerId);
      } catch {
        // 指针已结束或元素已卸载，浏览器会自行释放。
      }
    }
    captureTarget = null;
    capturePointerId = null;
  }

  function capture(element: HTMLElement, pointerId: number): void {
    captureTarget = element;
    capturePointerId = pointerId;
    if (typeof element.setPointerCapture !== 'function') return;
    try {
      element.setPointerCapture(pointerId);
    } catch {
      // 合成事件或已失效的指针：保持未捕获状态，后续事件仍会冒泡到容器。
    }
  }

  function settlePage(): void {
    trackAnimated.value = true;
    dragOffset.value = 0;
  }

  /** 清掉进行中的拖动、捕获与动画；方向切换和尺寸变化都走这里。 */
  function resetSwipe(): void {
    releaseCapture();
    swipe = null;
    dragOffset.value = 0;
    trackAnimated.value = false;
  }

  function goToPage(index: number): void {
    releaseCapture();
    swipe = null;
    store.setCurrentPage(index);
    settlePage();
  }

  function onPagesPointerDown(event: PointerEvent): void {
    if (blocked() || swipe || !event.isPrimary || event.button !== 0) return;
    // 任何一次新的按下都清掉上一次的抑制标记，避免误吞这次点击。
    suppressClick = false;
    // 纵向模式：页内还有滚动距离时优先原生滚动，拖动不翻页。
    if (!horizontal.value && pageScrollable()) return;
    if (event.target instanceof Element && event.target.closest(INTERACTIVE_SELECTOR)) return;

    swipe = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      startTime: event.timeStamp,
      axisAccepted: null,
    };
  }

  function onPagesPointerMove(event: PointerEvent): void {
    if (swipe?.pointerId !== event.pointerId || blocked()) return;

    const dx = event.clientX - swipe.startX;
    const dy = event.clientY - swipe.startY;

    if (swipe.axisAccepted === null) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) < SWIPE_DIRECTION_LOCK_PX) return;
      const locked = axisDelta(dx, dy, direction.value);
      swipe.axisAccepted = Math.abs(locked.primary) > Math.abs(locked.cross);
      if (!swipe.axisAccepted) return;
      capture(event.currentTarget as HTMLElement, event.pointerId);
      trackAnimated.value = false;
      suppressClick = true;
    }
    if (swipe.axisAccepted !== true) return;

    const { primary } = axisDelta(dx, dy, direction.value);
    // 首页和末页做橡皮筋回弹，阻尼 0.3。
    const atStart = store.currentPage === 0 && primary > 0;
    const atEnd = store.currentPage === store.totalPages - 1 && primary < 0;
    dragOffset.value = atStart || atEnd ? primary * EDGE_DAMPING : primary;
  }

  function onPagesPointerCancel(event: PointerEvent): void {
    if (swipe?.pointerId !== event.pointerId) return;
    const wasAccepted = swipe.axisAccepted === true;
    swipe = null;
    releaseCapture();
    if (wasAccepted) settlePage();
  }

  /** 捕获期间指针离开元素属于正常拖动，不能当作取消。 */
  function onPagesPointerLeave(event: PointerEvent): void {
    if (capturePointerId === event.pointerId) return;
    onPagesPointerCancel(event);
  }

  function onPagesPointerUp(event: PointerEvent): void {
    if (swipe?.pointerId !== event.pointerId) return;
    const state = swipe;
    swipe = null;
    releaseCapture();

    const dx = event.clientX - state.startX;
    const dy = event.clientY - state.startY;
    const { primary, cross } = axisDelta(dx, dy, direction.value);
    const distance = Math.abs(primary);
    const accepted = state.axisAccepted ?? distance > Math.abs(cross);
    const elapsed = Math.max(1, event.timeStamp - state.startTime);
    const threshold =
      event.pointerType === 'mouse'
        ? MOUSE_SWIPE_DISTANCE_PX
        : Math.min(56, Math.max(32, pageExtent.value * 0.05));
    const passedDistance = distance >= threshold;
    const passedVelocity =
      distance >= SWIPE_FLICK_MIN_PX && distance / elapsed >= SWIPE_FLICK_SPEED;

    if (!blocked() && accepted && (passedDistance || passedVelocity)) {
      suppressClick = true;
      goToPage(primary < 0 ? store.currentPage + 1 : store.currentPage - 1);
    } else if (state.axisAccepted) {
      settlePage();
    }
  }

  function onPagesClickCapture(event: MouseEvent): void {
    if (!suppressClick || event.detail === 0) return;
    suppressClick = false;
    event.preventDefault();
    event.stopPropagation();
  }

  // 页数、当前页或步长变化时轨道需要重新对齐；进行中的手势一并释放。
  watch(
    () => [store.currentPage, store.totalPages, pageExtent.value],
    () => {
      releaseCapture();
      swipe = null;
      dragOffset.value = 0;
    },
  );

  // 方向切换：同一渲染周期内禁用过渡并回正，禁止横向位移插值到纵向。
  watch(direction, () => resetSwipe(), { flush: 'sync' });

  let motionQuery: MediaQueryList | undefined;
  function onMotionChange(event: MediaQueryListEvent): void {
    reducedMotion.value = event.matches;
  }

  onMounted(() => {
    if (typeof window.matchMedia !== 'function') return;
    motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    reducedMotion.value = motionQuery.matches;
    motionQuery.addEventListener?.('change', onMotionChange);
  });

  onBeforeUnmount(() => {
    motionQuery?.removeEventListener?.('change', onMotionChange);
    resetSwipe();
  });

  return {
    trackStyle,
    pageStyle,
    goToPage,
    resetSwipe,
    onPagesPointerDown,
    onPagesPointerMove,
    onPagesPointerCancel,
    onPagesPointerLeave,
    onPagesPointerUp,
    onPagesClickCapture,
  };
}
