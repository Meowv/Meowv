import { computed, onMounted, ref, watch, type Ref } from 'vue';
import type { useDesktopStore } from '../stores/desktop';

export function usePageSwipe(
  store: ReturnType<typeof useDesktopStore>,
  viewport: Readonly<Ref<{ width: number; height: number }>>,
  blocked: () => boolean,
) {
  const trackOffset = ref(0);
  const trackAnimated = ref(true);

  const pageWidth = computed(() => viewport.value.width);

  const trackStyle = computed(() => ({
    width: `${pageWidth.value * store.visiblePages.length}px`,
    transform: `translate3d(${trackOffset.value}px, 0, 0)`,
    transition: trackAnimated.value ? 'transform 0.4s cubic-bezier(0.25, 1, 0.5, 1)' : 'none',
  }));

  const pageStyle = computed(() => ({ width: `${pageWidth.value}px` }));

  function applyPageOffset(animated = true): void {
    trackAnimated.value = animated;
    trackOffset.value = -store.currentPage * pageWidth.value;
  }

  function goToPage(index: number): void {
    store.setCurrentPage(index);
    applyPageOffset(true);
  }

  // 滑动状态
  const SWIPE_DIRECTION_LOCK_PX = 10;
  const SWIPE_DISTANCE_RATIO = 0.2;
  const SWIPE_VELOCITY = 0.3;
  const EDGE_DAMPING = 0.3;

  let swipe: {
    pointerId: number;
    startX: number;
    startY: number;
    startTime: number;
    currentX: number;
    horizontal: boolean | null;
  } | null = null;

  function onPagesPointerDown(event: PointerEvent): void {
    if (blocked() || swipe || !event.isPrimary || event.button !== 0) return;
    if ((event.target as HTMLElement).closest('[data-item-id], button, input')) return;

    swipe = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      startTime: performance.now(),
      currentX: event.clientX,
      horizontal: null,
    };
    trackAnimated.value = false;
  }

  function onPagesPointerMove(event: PointerEvent): void {
    if (swipe?.pointerId !== event.pointerId || blocked()) return;

    const dx = event.clientX - swipe.startX;
    const dy = event.clientY - swipe.startY;

    if (swipe.horizontal === null) {
      if (Math.abs(dx) > SWIPE_DIRECTION_LOCK_PX || Math.abs(dy) > SWIPE_DIRECTION_LOCK_PX) {
        swipe.horizontal = Math.abs(dx) > Math.abs(dy);
        if (swipe.horizontal)
          (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
      }
      if (swipe.horizontal !== true) return;
    }
    if (swipe.horizontal !== true) return;

    swipe.currentX = event.clientX;

    // 首页和末页做橡皮筋回弹，与原实现一致（阻尼 0.3）。
    const atStart = store.currentPage === 0 && dx > 0;
    const atEnd = store.currentPage === store.totalPages - 1 && dx < 0;
    const delta = atStart || atEnd ? dx * EDGE_DAMPING : dx;

    trackOffset.value = -store.currentPage * pageWidth.value + delta;
  }

  function onPagesPointerCancel(event: PointerEvent): void {
    if (swipe?.pointerId !== event.pointerId) return;
    swipe = null;
    applyPageOffset(true);
  }

  function onPagesPointerUp(event: PointerEvent): void {
    if (swipe?.pointerId !== event.pointerId) return;
    const state = swipe;
    swipe = null;

    if (state.horizontal !== true) {
      applyPageOffset(true);
      return;
    }

    const dx = state.currentX - state.startX;
    const elapsed = Math.max(1, performance.now() - state.startTime);
    const velocity = Math.abs(dx) / elapsed;

    const passedDistance = Math.abs(dx) > pageWidth.value * SWIPE_DISTANCE_RATIO;
    const passedVelocity = velocity > SWIPE_VELOCITY;

    if (passedDistance || passedVelocity) {
      goToPage(dx < 0 ? store.currentPage + 1 : store.currentPage - 1);
    } else {
      applyPageOffset(true);
    }
  }

  onMounted(() => applyPageOffset(false));

  // 页数在用户操作中变化时（增删引起级联），保持轨道对齐。
  watch(
    () => [store.currentPage, store.totalPages, pageWidth.value],
    () => applyPageOffset(true),
  );

  return {
    trackStyle,
    pageStyle,
    goToPage,
    onPagesPointerDown,
    onPagesPointerMove,
    onPagesPointerCancel,
    onPagesPointerUp,
  };
}
