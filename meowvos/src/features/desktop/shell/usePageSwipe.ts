import { computed, ref, watch, type Ref } from 'vue';
import type { useDesktopStore } from '../stores/desktop';

export function usePageSwipe(
  store: ReturnType<typeof useDesktopStore>,
  viewport: Readonly<Ref<{ width: number; height: number }>>,
  blocked: () => boolean,
) {
  const dragOffset = ref(0);
  const trackAnimated = ref(false);

  const pageWidth = computed(() => viewport.value.width);

  const trackStyle = computed(() => ({
    width: `${pageWidth.value * store.visiblePages.length}px`,
    transform: `translate3d(${dragOffset.value - store.currentPage * pageWidth.value}px, 0, 0)`,
    transition: trackAnimated.value ? 'transform 0.4s cubic-bezier(0.25, 1, 0.5, 1)' : 'none',
  }));

  const pageStyle = computed(() => ({ width: `${pageWidth.value}px` }));

  function settlePage(): void {
    trackAnimated.value = true;
    dragOffset.value = 0;
  }

  function goToPage(index: number): void {
    swipe = null;
    store.setCurrentPage(index);
    settlePage();
  }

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
    horizontal: boolean | null;
  } | null = null;

  function onPagesPointerDown(event: PointerEvent): void {
    if (blocked() || swipe || !event.isPrimary || event.button !== 0) return;
    suppressClick = false;
    if ((event.target as Element).closest('[data-item-id], a, button, input')) return;

    swipe = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      startTime: event.timeStamp,
      horizontal: null,
    };
  }

  function onPagesPointerMove(event: PointerEvent): void {
    if (swipe?.pointerId !== event.pointerId || blocked()) return;

    const dx = event.clientX - swipe.startX;
    const dy = event.clientY - swipe.startY;

    if (swipe.horizontal === null && Math.max(Math.abs(dx), Math.abs(dy)) >= SWIPE_DIRECTION_LOCK_PX) {
      swipe.horizontal = Math.abs(dx) > Math.abs(dy);
      if (swipe.horizontal) {
        (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
        trackAnimated.value = false;
        suppressClick = true;
      }
    }
    if (swipe.horizontal !== true) return;

    // 首页和末页做橡皮筋回弹，与原实现一致（阻尼 0.3）。
    const atStart = store.currentPage === 0 && dx > 0;
    const atEnd = store.currentPage === store.totalPages - 1 && dx < 0;
    dragOffset.value = atStart || atEnd ? dx * EDGE_DAMPING : dx;
  }

  function onPagesPointerCancel(event: PointerEvent): void {
    if (swipe?.pointerId !== event.pointerId) return;
    const wasHorizontal = swipe.horizontal === true;
    swipe = null;
    if (wasHorizontal) settlePage();
  }

  function onPagesPointerUp(event: PointerEvent): void {
    if (swipe?.pointerId !== event.pointerId) return;
    const state = swipe;
    swipe = null;

    const dx = event.clientX - state.startX;
    const dy = event.clientY - state.startY;
    const distance = Math.abs(dx);
    const horizontal = state.horizontal ?? distance > Math.abs(dy);
    const elapsed = Math.max(1, event.timeStamp - state.startTime);
    const threshold = event.pointerType === 'mouse'
      ? MOUSE_SWIPE_DISTANCE_PX
      : Math.min(56, Math.max(32, pageWidth.value * 0.05));
    const passedDistance = distance >= threshold;
    const passedVelocity = distance >= SWIPE_FLICK_MIN_PX && distance / elapsed >= SWIPE_FLICK_SPEED;

    if (!blocked() && horizontal && (passedDistance || passedVelocity)) {
      suppressClick = true;
      goToPage(dx < 0 ? store.currentPage + 1 : store.currentPage - 1);
    } else if (state.horizontal) {
      settlePage();
    }
  }

  function onPagesClickCapture(event: MouseEvent): void {
    if (!suppressClick || event.detail === 0) return;
    suppressClick = false;
    event.preventDefault();
    event.stopPropagation();
  }

  // 页数在用户操作中变化时（增删引起级联），保持轨道对齐。
  watch(
    () => [store.currentPage, store.totalPages, pageWidth.value],
    () => {
      swipe = null;
      dragOffset.value = 0;
    },
  );

  return {
    trackStyle,
    pageStyle,
    goToPage,
    onPagesPointerDown,
    onPagesPointerMove,
    onPagesPointerCancel,
    onPagesPointerUp,
    onPagesClickCapture,
  };
}
