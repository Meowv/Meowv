import {
  computed,
  onBeforeUnmount,
  onMounted,
  ref,
  toValue,
  type CSSProperties,
  type MaybeRefOrGetter,
  type Ref,
} from 'vue';
import { centredRect, type Viewport, type WindowRect } from '@/shared/windows/geometry';

/** 弹框初始定位锚点；居中用于对话框，右上角用于提示队列。 */
export type PopupAnchor = 'center' | 'top-right';

export interface PopupGeometryOptions {
  anchor?: PopupAnchor;
  /** 距视口边缘的间距，仅用于 top-right。 */
  margin?: number;
  bottomInset?: MaybeRefOrGetter<number>;
}

export interface PopupDragOptions {
  /** 标题栏或可拖动区域；事件绑定在该元素上。 */
  handle: Ref<HTMLElement | null>;
  /** 当前窗口矩形。 */
  getRect: (event: PointerEvent) => WindowRect;
  /** 拖拽过程中写回新矩形。 */
  setRect: (rect: WindowRect) => void;
  viewport?: MaybeRefOrGetter<Viewport>;
  disabled?: MaybeRefOrGetter<boolean>;
  /** 该选择器命中的子元素不触发拖拽，默认忽略 data-no-drag。 */
  ignoreSelector?: string;
  /** 超过该距离才认定为拖拽，避免影响按钮点击。 */
  threshold?: number;
  /** 位置约束；浮动窗口可传入自己的 clampWindowRect。 */
  clamp?: (rect: WindowRect, viewport: Viewport) => WindowRect;
  onDragStart?: () => void;
  onDragMove?: (event: PointerEvent) => void;
  onDragEnd?: () => void;
  /** 仅在实际拖动后松手时触发，取消和失焦不提交。 */
  onDrop?: (event: PointerEvent, origin: WindowRect) => void;
}

function readViewport(): Viewport {
  return {
    width: typeof window === 'undefined' ? 1280 : window.innerWidth,
    height: typeof window === 'undefined' ? 800 : window.innerHeight,
  };
}

/** 通用弹框边界：只保证完整可见，不套用浮动窗口的 420×360 最小值。 */
export function clampPopupRect(rect: WindowRect, viewport: Viewport, margin = 8): WindowRect {
  const width = Math.min(rect.width, viewport.width);
  const height = Math.min(rect.height, viewport.height);
  const top = viewport.top ?? 0;
  return {
    x: Math.max(margin, Math.min(rect.x, viewport.width - width - margin)),
    y: top + Math.max(margin, Math.min(rect.y - top, viewport.height - height - margin)),
    width,
    height,
  };
}

/**
 * 为没有独立窗口 rect 的浮层提供“测量 + 固定定位”的位置模型。
 * 拖拽只改 left/top，不碰 transform，避免与 animate-scaleIn 等入场动画冲突。
 */
export function usePopupGeometry(
  panel: Ref<HTMLElement | null>,
  options: PopupGeometryOptions = {},
) {
  const { anchor = 'center', margin = 16 } = options;
  function availableViewport(): Viewport {
    const area = readViewport();
    return { ...area, height: Math.max(1, area.height - (toValue(options.bottomInset) ?? 0)) };
  }
  const viewport = ref<Viewport>(availableViewport());
  const rect = ref<WindowRect>({ x: 0, y: 0, width: 0, height: 0 });
  let observer: ResizeObserver | null = null;

  function measure(reset: boolean): void {
    const element = panel.value;
    if (!element) return;
    const width = element.offsetWidth;
    const height = element.offsetHeight;
    // 空提示队列高度为 0，但仍需先确定右上角 x 坐标。
    if (width === 0 || (height === 0 && anchor !== 'top-right')) return;

    viewport.value = availableViewport();
    rect.value = reset
      ? clampPopupRect(
          anchor === 'top-right'
            ? { x: viewport.value.width - width - margin, y: margin, width, height }
            : centredRect(width, height, viewport.value),
          viewport.value,
          margin,
        )
      : clampPopupRect({ ...rect.value, width, height }, viewport.value, margin);
  }

  function onResize(): void {
    measure(false);
  }

  onMounted(() => {
    measure(true);
    if (panel.value && typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(() => measure(false));
      observer.observe(panel.value);
    }
    window.addEventListener('resize', onResize);
  });

  onBeforeUnmount(() => {
    observer?.disconnect();
    observer = null;
    window.removeEventListener('resize', onResize);
  });

  const style = computed<CSSProperties>(() => ({
    position: 'fixed',
    left: `${rect.value.x}px`,
    top: `${rect.value.y}px`,
  }));

  return { rect, viewport, style, measure };
}

/**
 * 所有弹框共享的标题栏拖拽。
 *
 * 只有超过 threshold 才进入拖拽，因此标题栏上的点击（关闭、重命名等）仍然可用；
 * 进入拖拽后吞掉伴随的 click，避免误触发按钮。
 */
export function usePopupDrag(options: PopupDragOptions) {
  const isDragging = ref(false);
  let pending: {
    pointerId: number;
    startX: number;
    startY: number;
    origin: WindowRect;
    active: boolean;
  } | null = null;

  function clearListeners(): void {
    window.removeEventListener('pointermove', onPointerMove);
    window.removeEventListener('pointerup', onPointerUp);
    window.removeEventListener('pointercancel', stop);
    window.removeEventListener('blur', stop);
  }

  function suppressClick(event: MouseEvent): void {
    event.preventDefault();
    event.stopPropagation();
    document.removeEventListener('click', suppressClick, true);
  }

  function stop(): void {
    if (pending?.active) {
      options.onDragEnd?.();
      isDragging.value = false;
      document.body.classList.remove('popup-dragging', 'window-dragging');
      // 延后移除，确保本次拖拽产生的 click 已被吞掉。
      setTimeout(() => document.removeEventListener('click', suppressClick, true), 0);
    }
    pending = null;
    clearListeners();
  }

  function onPointerMove(event: PointerEvent): void {
    if (!pending || event.pointerId !== pending.pointerId) return;
    const dx = event.clientX - pending.startX;
    const dy = event.clientY - pending.startY;

    if (!pending.active) {
      if (Math.hypot(dx, dy) < (options.threshold ?? 4)) return;
      pending.active = true;
      isDragging.value = true;
      document.body.classList.add('popup-dragging', 'window-dragging');
      document.addEventListener('click', suppressClick, true);
      options.onDragStart?.();
    }

    event.preventDefault();
    options.onDragMove?.(event);
    const viewport = options.viewport ? toValue(options.viewport) : readViewport();
    const clamp = options.clamp ?? clampPopupRect;
    options.setRect(
      clamp({ ...pending.origin, x: pending.origin.x + dx, y: pending.origin.y + dy }, viewport),
    );
  }

  function onPointerUp(event: PointerEvent): void {
    if (!pending || pending.pointerId !== event.pointerId) return;
    const { active, origin } = pending;
    stop();
    if (active) options.onDrop?.(event, origin);
  }

  function onPointerDown(event: PointerEvent): void {
    if (options.disabled ? toValue(options.disabled) : false) return;
    if (event.button !== 0 || !event.isPrimary || pending) return;
    const target = event.target as HTMLElement | null;
    if (target?.closest(options.ignoreSelector ?? '[data-no-drag]')) return;

    pending = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      origin: { ...options.getRect(event) },
      active: false,
    };
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', stop);
    window.addEventListener('blur', stop);
  }

  onBeforeUnmount(() => {
    stop();
    document.body.classList.remove('popup-dragging', 'window-dragging');
  });

  return { isDragging, onPointerDown, stop };
}
