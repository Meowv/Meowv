import { computed, nextTick, onBeforeUnmount, ref, shallowRef, type Ref } from 'vue';
import type {
  DesktopItem,
  DesktopItemType,
  DesktopPosition,
  DesktopScrollDirection,
} from '@/domain/desktop';
import { DOCK_PIN_LIMIT } from '@/domain/dock';
import { APPS_APP_ID, isSystemAppId } from '@/domain/systemApps';
import {
  COLLISION_DISTANCE_COEFFICIENT,
  CollisionEngine,
  FOLDER_DROP_OUT_ID,
  FOLDER_OVERLAP_THRESHOLD,
  PAGE_DROP_PREFIX,
  nearestCandidates,
  overlapRatio,
  type Rect,
} from '../engine/collisionEngine';
import {
  DragEngine,
  type DragCancelReason,
  type DragPhase,
  type DragSubject,
} from '../engine/dragEngine';
import { FlipManager, toFlipRect } from '../engine/flipAnimation';
import type { PageReflow } from '../engine/freePlacement';

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

export type KeyboardDirection = 'up' | 'down' | 'left' | 'right';

/**
 * 整个手势共用一条动画时间线。参数由 WAAPI 关键帧与 CSS 占位符落位（desktop.css）共享，
 * 保证两层同时结束。
 */
const DROP_SETTLE_MS = 220;
const DROP_SETTLE_EASING = 'cubic-bezier(0.18, 0.67, 0.6, 1.22)';
const PREVIEW_ENTER_MS = 160;
const PREVIEW_ENTER_EASING = 'cubic-bezier(0.2, 0.9, 0.3, 1)';

/** 拿起动画：从略小放大到轻微抬起，不做突兀弹跳。 */
const PREVIEW_ENTER_SCALE = 0.94;
const PREVIEW_LIFT_SCALE_ICON = 1.1;
const PREVIEW_LIFT_SCALE_WIDGET = 1.02;
const PREVIEW_SETTLE_SCALE = 0.98;
/** 浮层静止时的透明度/缩放；集中定义以便 CSS 与 WAAPI 共用同一来源。 */
const PREVIEW_REST_OPACITY = 0.9;

/** 多格组件的预览重排间隔至少 150ms。 */
const WIDGET_REORDER_INTERVAL_MS = 150;
/** 边缘停留多久切一页；切页后需离开边缘并等冷却结束才能再次触发。 */
const EDGE_PAGE_HOLD_MS = 450;
const EDGE_PAGE_COOLDOWN_MS = 500;
/** 边缘自动滚动的速度（像素/帧）。 */
const EDGE_SCROLL_SPEED = 10;
export const DOCK_DROP_PREFIX = 'dock-insert:';
export const DOCK_REMOVE_ID = 'dock-remove';
const DOCK_APP_DESKTOP_ID = 'dock-app-desktop';
const DROP_AREA_SELECTOR = '[data-page-drop], [data-folder-panel]';

/**
 * 计算程序坞拖拽时的预览顺序。
 *
 * 目标 id 中的索引来自当前槽位数组（仍包含从程序坞拿起的项目），与 `pinToDock` 的入参一致；
 * 因此这里必须先移除源项，再按同一规则修正索引，才能和释放后的真实顺序完全相同。
 */
export function dockPreviewPins(
  pins: readonly string[],
  draggedId: string,
  fromDock: boolean,
  targetId: string | null,
): string[] | null {
  if (targetId === DOCK_REMOVE_ID) return fromDock ? pins.filter((id) => id !== draggedId) : null;
  if (!targetId?.startsWith(DOCK_DROP_PREFIX)) return null;

  const requested = Number(targetId.slice(DOCK_DROP_PREFIX.length));
  if (!Number.isFinite(requested)) return null;

  const next = pins.filter((id) => id !== draggedId);
  if (next.length >= DOCK_PIN_LIMIT) return null;
  const oldIndex = fromDock ? pins.indexOf(draggedId) : -1;
  const insertAt = oldIndex >= 0 && oldIndex < requested ? requested - 1 : requested;
  next.splice(Math.max(0, Math.min(insertAt, next.length)), 0, draggedId);
  return next;
}
const MERGE_CENTER_INSET = 0.2;
const GRID_DROP_ID = '__desktop-grid-drop';

interface Point {
  x: number;
  y: number;
}

interface SlotSnapshot {
  anchor: HTMLElement;
  width: number;
  slots: Map<string, Rect>;
  targets: Array<{ id: string; rect: Rect }>;
}

function containsPoint(rect: Rect | undefined, { x, y }: Point, inset = 0): boolean {
  if (!rect) return false;
  const insetX = rect.width * inset;
  const insetY = rect.height * inset;
  return (
    x >= rect.left + insetX &&
    x < rect.left + rect.width - insetX &&
    y >= rect.top + insetY &&
    y < rect.top + rect.height - insetY
  );
}

function isMergeTarget(type: DesktopItemType | null): boolean {
  return type === 'link' || type === 'folder';
}

function canMergeFromPage(subject: DragSubject): boolean {
  return (
    subject.container === 'page' &&
    (subject.type === 'link' || subject.type === 'app') &&
    !isSystemAppId(subject.id)
  );
}

function itemElements(areas: Iterable<HTMLElement>): Map<string, HTMLElement> {
  const elements = new Map<string, HTMLElement>();
  for (const area of areas) {
    area.querySelectorAll<HTMLElement>('[data-item-id], [data-dock-item]').forEach((element) => {
      const id = element.dataset.itemId ?? element.dataset.dockItem;
      if (id) elements.set(id, element);
    });
  }
  return elements;
}

function flipElement(element: HTMLElement): HTMLElement {
  // 文件夹封面链接在打开按钮之外，重排时让两者一起移动。
  return element.closest<HTMLElement>('[data-folder-icon-root]') ?? element;
}

/** 半像素对齐让预览保持清晰，同时避免快速移动时出现整像素抖动。 */
function snap(value: number): number {
  return Math.round(value * 2) / 2;
}

export type CommitTarget =
  | { kind: 'reorder' | 'into-folder' | 'merge-folder'; targetId: string }
  | { kind: 'to-page'; pageIndex: number }
  | { kind: 'pin-to-dock'; index: number }
  | { kind: 'dock-app-to-desktop'; point: Point }
  | { kind: 'place'; plan: PageReflow; position?: DesktopPosition }
  | { kind: 'unpin-from-dock' | 'folder-out' | 'none' };

interface GridDrop {
  pageIndex: number;
  position: DesktopPosition;
  plan: PageReflow;
  /** 指针经过多个格子时，复杂让位等到同一候选稳定后再播放。 */
  deferPreview?: boolean;
  /** 相对网格原点的落点矩形。 */
  rect: Rect;
}

interface UseDesktopDragOptions {
  root: Ref<HTMLElement | null>;
  lookupType: (id: string) => DesktopItemType | null;
  lookupItem: (id: string) => DesktopItem | null;
  onStart?: (subject: DragSubject) => void;
  isCurrent?: () => boolean;
  onCommit: (subject: DragSubject, target: CommitTarget) => boolean | void;
  onPreview: (subject: DragSubject, targetId: string | null, plan?: PageReflow) => void;
  onFinish: () => void;
  dockEnabled?: (subject: DragSubject) => boolean;
  /** 已提交的程序坞顺序；预览项不能参与命中索引计算。 */
  dockSlotIds?: () => readonly string[];
  findGridDrop?: (
    id: string,
    pageIndex: number,
    origin: Rect,
    point: Point,
    draggedRect: Rect,
    sourceRect: Rect | undefined,
    previous: GridDrop | null,
  ) => GridDrop | null;
  /** 仅键盘导航用于前往上一页/下一页。 */
  pageIndex?: () => number;
  totalPages?: () => number;
  /** 普通翻页轴；键盘跨页只在分页轴上生效。 */
  direction?: () => DesktopScrollDirection;
  /** 指针是否停在分页边缘：-1 上一页，1 下一页，0 不在边缘。 */
  pageEdgeStep?: (point: Point) => -1 | 0 | 1;
  /** 边缘停留达到阈值后切页；shell 负责实际导航。 */
  onPageEdge?: (step: -1 | 1) => void;
  /** 取消跨页拖拽后回到起始页。 */
  onPageRestore?: (pageIndex: number) => void;
}

export function useDesktopDrag(options: UseDesktopDragOptions) {
  const phase = ref<DragPhase>('idle');
  const draggingId = ref<string | null>(null);
  const targetId = ref<string | null>(null);
  const mergeTargetId = ref<string | null>(null);
  const gridDrop = shallowRef<GridDrop | null>(null);
  const grabSize = ref({ width: 0, height: 0 });
  const settling = ref(false);
  const externalItem = shallowRef<DesktopItem | null>(null);
  const widgetSnapshot = shallowRef<HTMLElement | null>(null);
  const collision = new CollisionEngine();
  const flip = new FlipManager({ durationMs: 190, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });

  let pointerId: number | null = null;
  let suppressClick = false;
  let releaseTimer: ReturnType<typeof setTimeout> | undefined;
  let sourceElement: HTMLElement | null = null;
  let sourceArea: HTMLElement | null = null;
  let targetArea: HTMLElement | null = null;
  let flipAreas: HTMLElement[] = [];
  let grabOffset = { x: 0, y: 0 };
  let latestPreviewPoint = { x: 0, y: 0 };
  let previewElement: HTMLElement | null = null;
  /** 同一浮层元素被新项复用时，防止重复播放拿起动画。 */
  let animatedPreviewId: string | null = null;
  let dropAnimation: Animation | null = null;
  let dropInnerAnimation: Animation | null = null;
  let enterAnimation: Animation | null = null;
  let liftEnterAnimation: Animation | null = null;
  let settlementTimer: ReturnType<typeof setTimeout> | undefined;
  let settlementId: string | null = null;
  /** 碰撞计算按 rAF 节流：高频鼠标的 pointermove 比帧率更快。 */
  let targetFrame: number | null = null;
  let pointerPoint: Point | null = null;
  let pendingRelease: Point | null = null;
  let lastWidgetReorderAt = -Infinity;
  let widgetPreviewTimer: ReturnType<typeof setTimeout> | undefined;
  const slotSnapshots = new Map<HTMLElement, SlotSnapshot>();
  let geometryDirty = false;
  let reflowTask: object | null = null;
  let commitTargetOverride: string | null | undefined;
  let commitMergeOverride: string | null = null;
  let commitRejected = false;
  let previewTargetId: string | null = null;
  let previewPlan: PageReflow | undefined;
  const keyboardDrag = ref(false);
  let keyboardSlots: {
    rects: Map<string, Rect>;
    current: string;
    pageIndex: number;
    exitDirection: KeyboardDirection | null;
  } | null = null;

  // 跨页拖拽：边缘停留、自动滚动与起始页记录。
  let edgeTimer: ReturnType<typeof setTimeout> | undefined;
  let edgeStep: -1 | 1 | null = null;
  /** 必须离开边缘后重新进入才允许再次切页。 */
  let edgeArmed = true;
  let edgeCooldownUntil = 0;
  let edgeScrollFrame: number | null = null;
  let originPageIndex: number | null = null;

  const engine = new DragEngine({
    onPhaseChange: (next) => {
      phase.value = next;
      if (next === 'idle') {
        keyboardDrag.value = false;
        keyboardSlots = null;
        targetId.value = null;
        mergeTargetId.value = null;
        if (settlementId === null) draggingId.value = null;
      }
    },
    onStart: (subject) => {
      originPageIndex = options.pageIndex?.() ?? null;
      if (pointerId === null) {
        sourceElement = findItem(subject.id);
        sourceArea = sourceElement?.closest<HTMLElement>(DROP_AREA_SELECTOR) ?? null;
        targetArea = null;
      } else if (sourceArea) {
        captureSlots(sourceArea);
      }
      // 在 Vue 重排或换页前冻结当前已有的卡片，不再创建一份有请求、计时器的实例。
      if (pointerId !== null && subject.type === 'widget' && !externalItem.value) {
        const body = sourceElement?.querySelector<HTMLElement>('[data-widget-body]');
        if (body) {
          const snapshot = body.cloneNode(true) as HTMLElement;
          snapshot.querySelectorAll('[id]').forEach((element) => element.removeAttribute('id'));
          widgetSnapshot.value = snapshot;
        }
      }
      draggingId.value = subject.id;
      options.onStart?.(subject);
      // 同一 tick 内开始新手势时 Vue 仍保留旧浮层，ref 回调不会再次执行。
      // 这里也重放拿起逻辑；id 守卫可避免元素全新挂载时动画执行两次。
      playPreviewEnter();
      if (externalItem.value) scheduleTargetUpdate();
    },
    onTargetChange: (id) => {
      targetId.value = id;
    },
    onMergeArm: (id) => {
      mergeTargetId.value = id;
    },
    onCommit: (id) => {
      const subject = engine.activeSubject;
      if (!subject) return;
      if (!keyboardDrag.value) suppressClick = true;
      if (options.isCurrent?.() === false) {
        commitRejected = true;
        return;
      }
      commitRejected =
        options.onCommit(
          subject,
          resolveTarget(
            commitTargetOverride === undefined ? id : commitTargetOverride,
            commitMergeOverride ?? engine.mergeTarget,
          ),
        ) === false;
    },
  });

  const draggingItem = computed(() =>
    draggingId.value ? (externalItem.value ?? options.lookupItem(draggingId.value)) : null,
  );
  const isDragging = computed(() => phase.value === 'dragging' || phase.value === 'targeting');
  const isKeyboardDragging = computed(() => keyboardDrag.value && isDragging.value);
  const previewStyle = computed(() => ({
    left: '0px',
    top: '0px',
    width: `${grabSize.value.width}px`,
    height: `${grabSize.value.height}px`,
  }));

  function findItem(id: string): HTMLElement | null {
    return (
      options.root.value?.querySelector<HTMLElement>(`[data-item-id="${CSS.escape(id)}"]`) ?? null
    );
  }

  /** 槽位以格子容器为原点，滚动时只需重读原点。预览重排不改变槽位身份。 */
  function captureSlots(
    area: HTMLElement,
    anchor = area.querySelector<HTMLElement>('[data-drag-grid]') ?? area,
    origin = anchor.getBoundingClientRect(),
  ): SlotSnapshot {
    const slots = new Map<string, Rect>();
    for (const [id, element] of itemElements([area])) {
      const rect = toFlipRect(element.getBoundingClientRect());
      slots.set(id, { ...rect, left: rect.left - origin.left, top: rect.top - origin.top });
    }
    const targets = [...slots]
      .filter(([id]) => id !== engine.activeSubject?.id)
      .map(([id, rect]) => ({ id, rect }));
    const snapshot = { anchor, width: origin.width, slots, targets };
    slotSnapshots.set(area, snapshot);
    return snapshot;
  }

  function snapshotForFlip(excludeId: string): void {
    const root = options.root.value;
    const dockTarget =
      engine.activeSubject?.container === 'dock' ||
      engine.target === DOCK_REMOVE_ID ||
      !!engine.target?.startsWith(DOCK_DROP_PREFIX);
    const dockTray = dockTarget ? root?.querySelector<HTMLElement>('[data-dock-tray]') : null;
    flipAreas = [...new Set([sourceArea, targetArea, dockTray])].filter(
      (area): area is HTMLElement => !!area && !!root?.contains(area),
    );
    flip.snapshot(
      [...itemElements(flipAreas)]
        .filter(([id]) => id !== excludeId)
        .map(
          ([id, element]) =>
            [id, toFlipRect(flipElement(element).getBoundingClientRect())] as const,
        ),
    );
  }

  function resolveTarget(id: string | null, mergeId: string | null): CommitTarget {
    if (id === DOCK_REMOVE_ID) return { kind: 'unpin-from-dock' };
    if (id === DOCK_APP_DESKTOP_ID && pendingRelease)
      return { kind: 'dock-app-to-desktop', point: pendingRelease };
    if (id?.startsWith(DOCK_DROP_PREFIX))
      return { kind: 'pin-to-dock', index: Number(id.slice(DOCK_DROP_PREFIX.length)) };
    if (!id) return { kind: 'none' };
    if (id === GRID_DROP_ID) {
      const plan = gridDrop.value?.plan;
      return plan?.result.valid
        ? { kind: 'place', plan, position: gridDrop.value?.position }
        : { kind: 'none' };
    }
    if (id === FOLDER_DROP_OUT_ID) return { kind: 'folder-out' };
    if (id.startsWith(PAGE_DROP_PREFIX)) {
      return { kind: 'to-page', pageIndex: Number(id.slice(PAGE_DROP_PREFIX.length)) };
    }
    if (mergeId === id) {
      const type = options.lookupType(id);
      if (type === 'folder') return { kind: 'into-folder', targetId: id };
      if (type === 'link') return { kind: 'merge-folder', targetId: id };
    }
    return { kind: 'reorder', targetId: id };
  }

  function applyPreviewPosition(x: number, y: number): void {
    if (!previewElement) return;
    previewElement.style.transform = `translate3d(${snap(x)}px, ${snap(y)}px, 0)`;
  }

  /** 抬起层是浮层的第一个子元素，所有缩放/透明度都作用在它上面。 */
  function previewInner(): HTMLElement | null {
    const inner = previewElement?.firstElementChild;
    return inner instanceof HTMLElement ? inner : null;
  }

  function liftScale(): number {
    return draggingItem.value?.type === 'widget'
      ? PREVIEW_LIFT_SCALE_WIDGET
      : PREVIEW_LIFT_SCALE_ICON;
  }

  /** 取消动画且不触发任何生命周期回调（未注册 finish/cancel 监听器）。 */
  function stopEnterAnimations(): void {
    enterAnimation?.cancel();
    enterAnimation = null;
    liftEnterAnimation?.cancel();
    liftEnterAnimation = null;
  }

  function stopDropAnimations(): void {
    dropAnimation?.cancel();
    dropAnimation = null;
    dropInnerAnimation?.cancel();
    dropInnerAnimation = null;
  }

  /**
   * 预览仅在激活后渲染。首次绘制之后位置更新保持命令式：
   * 让每次 pointermove 都响应式更新会重渲染整个桌面，浮层因此滞后。
   *
   * 缩放、透明度与阴影由**一条** WAAPI 时间线驱动。模板不切换 `scale-*` 类
   * （Tailwind v4 写的是独立的 `scale` 属性，`transition-transform` 不会过渡），
   * 也不注册 finish/cancel 监听器，因此上一项落位期间拿起新项不会把它取消到卸载。
   */
  function playPreviewEnter(): void {
    const element = previewElement;
    const id = draggingId.value;
    if (!element || !id || animatedPreviewId === id) return;
    animatedPreviewId = id;
    stopDropAnimations();
    stopEnterAnimations();
    element.style.opacity = '1';
    applyPreviewPosition(latestPreviewPoint.x, latestPreviewPoint.y);

    const inner = previewInner();
    const lift = liftScale();
    if (inner) {
      // 内联静止状态 = 拿起动画的最后一帧，也是落位动画的第一帧。
      // 拿起动画没有 `fill: forwards`，结束后会精确回到这些值。
      inner.style.scale = String(lift);
      inner.style.opacity = String(PREVIEW_REST_OPACITY);
    }
    if (prefersReducedMotion() || typeof element.animate !== 'function') return;

    enterAnimation = element.animate([{ opacity: 0 }, { opacity: 1 }], {
      duration: PREVIEW_ENTER_MS,
      easing: PREVIEW_ENTER_EASING,
    });
    if (inner && typeof inner.animate === 'function') {
      liftEnterAnimation = inner.animate(
        [
          { scale: String(PREVIEW_ENTER_SCALE), opacity: 0 },
          { scale: String(lift), opacity: PREVIEW_REST_OPACITY },
        ],
        { duration: PREVIEW_ENTER_MS, easing: PREVIEW_ENTER_EASING },
      );
    }
  }

  function bindWidgetSnapshot(element: unknown): void {
    const snapshot = widgetSnapshot.value;
    if (element instanceof HTMLElement && snapshot && snapshot.parentNode !== element) {
      element.replaceChildren(snapshot);
    }
  }

  function bindPreviewElement(element: unknown): void {
    previewElement = element instanceof HTMLElement ? element : null;
    if (!previewElement) {
      animatedPreviewId = null;
      return;
    }
    playPreviewEnter();
  }

  function emitPreview(subject: DragSubject, targetId: string | null, plan?: PageReflow): void {
    if (targetId === previewTargetId && plan === previewPlan) return;
    previewTargetId = targetId;
    previewPlan = plan;
    options.onPreview(subject, targetId, plan);
  }

  function setZone(subject: DragSubject, id: string | null, releasing: boolean): void {
    collision.reset();
    gridDrop.value = null;
    engine.setCandidate(id, null, false);
    if (releasing) return;
    // 程序坞目标编码了插入位置，必须交给预览层计算让位；其他区域继续清空预览。
    const dockPreview = id === DOCK_REMOVE_ID || id?.startsWith(DOCK_DROP_PREFIX) ? id : null;
    emitPreview(subject, dockPreview);
  }

  /** 滚动或新指针采样都可请求更新，但一帧内只做一次命中检测。 */
  function scheduleTargetUpdate(): void {
    if (targetFrame !== null || pendingRelease) return;
    targetFrame = requestAnimationFrame(() => {
      targetFrame = null;
      if (pointerPoint) performTargetUpdate(pointerPoint);
    });
  }

  // ---------------------------------------------------------------------------
  // 跨页拖拽：边缘停留切页
  // ---------------------------------------------------------------------------

  function pageScrollTarget(): HTMLElement | null {
    if (engine.activeSubject?.container !== 'page') return null;
    return targetArea ?? sourceArea;
  }

  function stopEdgeScroll(): void {
    if (edgeScrollFrame !== null) {
      cancelAnimationFrame(edgeScrollFrame);
      edgeScrollFrame = null;
    }
  }

  /** 纵向溢出页：边缘先自动滚到边界，滚不动了才排队切页。 */
  function runEdgeScroll(step: -1 | 1): void {
    if (edgeScrollFrame !== null) return;
    const tick = (): void => {
      edgeScrollFrame = null;
      if (!engine.isDragging) return;
      const page = pageScrollTarget();
      if (!page) return;
      const before = page.scrollTop;
      page.scrollTop = before + (step > 0 ? EDGE_SCROLL_SPEED : -EDGE_SCROLL_SPEED);
      if (page.scrollTop === before) return;
      if (pointerPoint) performTargetUpdate(pointerPoint);
      edgeScrollFrame = requestAnimationFrame(tick);
    };
    edgeScrollFrame = requestAnimationFrame(tick);
  }

  function edgePageScrollsFirst(step: -1 | 1): boolean {
    const page = pageScrollTarget();
    if (!page) return false;
    const canMove =
      step > 0 ? page.scrollTop < page.scrollHeight - page.clientHeight - 1 : page.scrollTop > 1;
    if (!canMove) {
      stopEdgeScroll();
      return false;
    }
    runEdgeScroll(step);
    return true;
  }

  function clearEdgeHold(): void {
    if (edgeTimer !== undefined) {
      clearTimeout(edgeTimer);
      edgeTimer = undefined;
    }
    edgeStep = null;
    stopEdgeScroll();
  }

  function updateEdgeHold(point: Point): void {
    if (!options.pageEdgeStep || !options.onPageEdge || !engine.isDragging) return;
    const step = options.pageEdgeStep(point);
    if (step === 0) {
      clearEdgeHold();
      edgeArmed = true;
      return;
    }
    if (!edgeArmed || performance.now() < edgeCooldownUntil) return;
    // 纵向溢出页先把页内滚到边界；此时不排队切页。
    if (options.direction?.() === 'vertical' && edgePageScrollsFirst(step)) return;

    if (edgeStep === step) return;
    if (edgeTimer !== undefined) clearTimeout(edgeTimer);
    edgeStep = step;
    edgeTimer = setTimeout(() => {
      edgeTimer = undefined;
      const pending = edgeStep;
      edgeStep = null;
      if (pending === null || !engine.isDragging) return;
      edgeArmed = false;
      edgeCooldownUntil = performance.now() + EDGE_PAGE_COOLDOWN_MS;
      options.onPageEdge?.(pending);
    }, EDGE_PAGE_HOLD_MS);
  }

  /** 切页后清掉按旧轨道测量的快照，并在下一帧重新命中当前页。 */
  function refreshAfterPageChange(): void {
    if (!engine.isDragging) return;
    slotSnapshots.clear();
    collision.reset();
    gridDrop.value = null;
    targetArea = null;
    geometryDirty = false;
    if (pointerPoint) performTargetUpdate(pointerPoint);
  }

  function refreshAfterReflow(subject: DragSubject, releasing: boolean): boolean {
    const shouldWaitForLayout =
      previewTargetId !== null || previewPlan !== undefined || (geometryDirty && releasing);
    slotSnapshots.clear();
    gridDrop.value = null;
    geometryDirty = false;
    if (!shouldWaitForLayout) return true;
    // 先恢复未重排的布局。Vue 更新后才能按原始顺序测量新尺寸的槽位。
    const task = {};
    reflowTask = task;
    emitPreview(subject, null);
    void nextTick(() => {
      if (reflowTask !== task) return;
      reflowTask = null;
      flip.cancelRunning();
      if (pendingRelease) finishPointerDrop();
      else if (pointerPoint) performTargetUpdate(pointerPoint);
    });
    return false;
  }

  function performTargetUpdate(point: Point, releasing = false): Rect | null | undefined {
    const subject = engine.activeSubject;
    const root = options.root.value;
    if (!subject || !root) return null;
    if (reflowTask) return undefined;
    if (options.isCurrent?.() === false) {
      setZone(subject, null, releasing);
      return null;
    }

    const hit = document.elementFromPoint(point.x, point.y);
    const tray = hit?.closest('[data-dock-tray]');
    const dockTarget =
      options.dockEnabled?.(subject) && tray && root.contains(tray) && !tray.closest('[inert]');
    if (dockTarget || subject.container === 'dock') {
      latestPreviewPoint = { x: point.x - grabOffset.x, y: point.y - grabOffset.y };
      applyPreviewPosition(latestPreviewPoint.x, latestPreviewPoint.y);
      if (dockTarget) {
        const slots = Array.from(tray.querySelectorAll<HTMLElement>('[data-dock-pinned]'));
        const committed =
          options.dockSlotIds?.() ?? slots.map((slot) => slot.dataset.dockItem ?? '');
        const next = slots.findIndex((slot) => {
          const rect = slot.getBoundingClientRect();
          return point.x < rect.left + rect.width / 2;
        });
        // `next` 是“移除源项后”的插入位；pinToDock 接收的是原始顺序索引，
        // 源项在它左侧时必须右移一位，否则程序坞内前移/后移会差一格。
        const sourceVisible = slots.some((slot) => slot.dataset.dockItem === subject.id);
        const oldIndex = sourceVisible ? -1 : committed.indexOf(subject.id);
        const remaining = next === -1 ? slots.length : next;
        const index = oldIndex >= 0 && remaining > oldIndex ? remaining + 1 : remaining;
        setZone(subject, DOCK_DROP_PREFIX + index, releasing);
      } else {
        const page = hit?.closest('[data-page-drop]:not([inert])');
        const desktop = hit?.closest('[data-page-drop], .desktop-pages-area');
        const appShortcut = isSystemAppId(subject.id) && page && root.contains(page);
        const canRemove = subject.id !== APPS_APP_ID && desktop && root.contains(desktop);
        setZone(
          subject,
          appShortcut ? DOCK_APP_DESKTOP_ID : canRemove ? DOCK_REMOVE_ID : null,
          releasing,
        );
      }
      return null;
    }
    const folder = hit?.closest<HTMLElement>('[data-folder-panel]');
    const page = hit?.closest<HTMLElement>('[data-page-drop]');
    const area = subject.container === 'folder' ? folder : page;
    // 桌面项可以落到任意非 inert 页；inert 页与文件夹外区域不接受。
    const validArea = area && root.contains(area) && !area.closest('[inert]') ? area : null;

    if (targetArea !== validArea) {
      collision.reset();
      targetArea = validArea;
    }

    const snapshot = validArea ? slotSnapshots.get(validArea) : undefined;
    const anchor = validArea
      ? (snapshot?.anchor ?? validArea.querySelector<HTMLElement>('[data-drag-grid]') ?? validArea)
      : null;
    const origin = anchor?.getBoundingClientRect();
    if (geometryDirty || (snapshot && origin && snapshot.width !== origin.width)) {
      if (!refreshAfterReflow(subject, releasing)) return undefined;
    }

    const activeSlots =
      validArea && anchor && origin
        ? (slotSnapshots.get(validArea) ?? captureSlots(validArea, anchor, origin))
        : null;
    if (sourceArea && root.contains(sourceArea)) {
      const { slots } = slotSnapshots.get(sourceArea) ?? captureSlots(sourceArea);
      const source = slots.get(subject.id);
      const { width, height } = grabSize.value;
      if (
        source &&
        source.width > 0 &&
        source.height > 0 &&
        (width !== source.width || height !== source.height)
      ) {
        grabOffset = {
          x: width > 0 ? (grabOffset.x * source.width) / width : source.width / 2,
          y: height > 0 ? (grabOffset.y * source.height) / height : source.height / 2,
        };
        grabSize.value = { width: source.width, height: source.height };
      }
    }

    latestPreviewPoint = { x: point.x - grabOffset.x, y: point.y - grabOffset.y };
    applyPreviewPosition(latestPreviewPoint.x, latestPreviewPoint.y);

    if (subject.container === 'folder' && !validArea) {
      const dropout = hit?.closest('[data-folder-dropout]');
      const sourceDropout = sourceArea?.closest('[data-folder-dropout]');
      const canDropOut = !folder && dropout && dropout === sourceDropout && root.contains(dropout);
      setZone(subject, canDropOut ? FOLDER_DROP_OUT_ID : null, releasing);
      return null;
    }
    // 页码圆点不再接受拖放：拖动范围限定在当前布局（当前页）内。
    if (!activeSlots || !origin) {
      setZone(subject, null, releasing);
      return null;
    }

    const { slots, targets } = activeSlots;
    const localPoint = { x: point.x - origin.left, y: point.y - origin.top };
    const draggedRect: Rect = {
      left: localPoint.x - grabOffset.x,
      top: localPoint.y - grabOffset.y,
      width: grabSize.value.width,
      height: grabSize.value.height,
    };
    const sourceSlot = slots.get(subject.id);
    const toViewport = (rect: Rect): Rect => ({
      ...rect,
      left: rect.left + origin.left,
      top: rect.top + origin.top,
    });
    if (options.findGridDrop && page && subject.container === 'page' && !externalItem.value) {
      const merge =
        sourceSlot && canMergeFromPage(subject)
          ? targets.find(
              ({ id, rect }) =>
                containsPoint(rect, localPoint, MERGE_CENTER_INSET) &&
                isMergeTarget(options.lookupType(id)),
            )
          : undefined;
      if (merge) {
        engine.setCandidate(merge.id, options.lookupType(merge.id), true);
        if (!releasing || engine.mergeTarget === merge.id) {
          gridDrop.value = null;
          if (!releasing) emitPreview(subject, null);
          return toViewport(merge.rect);
        }
      }

      const drop = options.findGridDrop(
        subject.id,
        Number(page.dataset.pageDrop),
        origin,
        localPoint,
        draggedRect,
        sourceSlot,
        gridDrop.value,
      );
      const changed = gridDrop.value?.plan !== drop?.plan;
      if (changed) {
        clearTimeout(widgetPreviewTimer);
        widgetPreviewTimer = undefined;
        gridDrop.value = drop;
      }
      const validDrop = drop?.plan.result.valid ? drop : null;
      engine.setCandidate(validDrop ? GRID_DROP_ID : null, null, false);
      if (!releasing && validDrop?.deferPreview) {
        // 落点框即时跟随。只延迟挤开其它卡片，不延迟松手，也不重新求解。
        if (changed) {
          emitPreview(subject, null);
          widgetPreviewTimer = setTimeout(() => {
            widgetPreviewTimer = undefined;
            if (gridDrop.value === validDrop) emitPreview(subject, null, validDrop.plan);
          }, WIDGET_REORDER_INTERVAL_MS);
        }
      } else if (!releasing) emitPreview(subject, null, validDrop?.plan);
      return validDrop
        ? toViewport({
            left: validDrop.rect.left + (validDrop.rect.width - grabSize.value.width) / 2,
            top: validDrop.rect.top,
            width: grabSize.value.width,
            height: grabSize.value.height,
          })
        : null;
    }

    if (containsPoint(sourceSlot, localPoint)) {
      setZone(subject, null, releasing);
      return sourceSlot ? toViewport(sourceSlot) : null;
    }

    const candidates = nearestCandidates(draggedRect, targets).filter(
      ({ distance }) =>
        distance <=
        Math.max(draggedRect.width, draggedRect.height) * COLLISION_DISTANCE_COEFFICIENT,
    );
    const canDragIntoFolder = canMergeFromPage(subject);
    // 从图标边缘拾取时，仍能用指针指向目标中心并触发合并。
    const centeredTarget = canDragIntoFolder
      ? candidates.find(
          ({ id }) =>
            containsPoint(slots.get(id), localPoint, MERGE_CENTER_INSET) &&
            isMergeTarget(options.lookupType(id)),
        )
      : undefined;
    const closest = centeredTarget?.id ?? candidates[0]?.id ?? null;
    const closestRect = closest ? (slots.get(closest) ?? null) : null;
    const closestType = closest ? options.lookupType(closest) : null;
    const canHoldForMerge = canDragIntoFolder && isMergeTarget(closestType);
    const canMerge =
      canHoldForMerge &&
      (centeredTarget !== undefined ||
        overlapRatio(draggedRect, closestRect) >= FOLDER_OVERLAP_THRESHOLD);
    const fallback = page ? PAGE_DROP_PREFIX + page.dataset.pageDrop : null;

    if (externalItem.value) {
      const target = closest ?? fallback;
      engine.setCandidate(target, closestType, false);
      if (!releasing) emitPreview(subject, target);
      return releasing && target === previewTargetId
        ? (page?.querySelector('[data-gallery-drop-slot]')?.getBoundingClientRect() ?? null)
        : null;
    }

    // 松手按最后的真实目标提交。合并仍要求同一目标已完成悬停计时，
    // setCandidate 会清除其他目标的合并状态。
    if (releasing) {
      engine.setCandidate(closest ?? fallback, closestType, canMerge);
      return closestRect ? toViewport(closestRect) : null;
    }

    const now = performance.now();
    const top =
      canHoldForMerge || subject.type === 'widget'
        ? closest
        : (collision.resolve(candidates, {
            activeRect: draggedRect,
            draggedType: subject.type,
            lookupType: options.lookupType,
            now,
          })[0]?.id ?? null);
    if (subject.type === 'widget' && top && top !== engine.target) {
      const remaining = WIDGET_REORDER_INTERVAL_MS - (now - lastWidgetReorderAt);
      if (remaining > 0) {
        if (widgetPreviewTimer === undefined) {
          widgetPreviewTimer = setTimeout(() => {
            widgetPreviewTimer = undefined;
            scheduleTargetUpdate();
          }, remaining);
        }
        return null;
      }
      lastWidgetReorderAt = now;
    }

    engine.setCandidate(top ?? fallback, top === closest ? closestType : null, canMerge);
    // 从接近目标起保留图标位置，避免进入合并区域前就把目标挪走。
    emitPreview(subject, canHoldForMerge ? null : top);
    return null;
  }

  function onPointerDown(
    event: PointerEvent,
    item: DesktopItem,
    container: DragSubject['container'],
    external?: { width: number; height: number },
  ): boolean {
    if (
      event.button !== 0 ||
      !event.isPrimary ||
      pointerId !== null ||
      engine.currentPhase !== 'idle'
    )
      return false;
    finishSettlement();
    // 新的按下事件必须测量真实布局，而不是上一次 FLIP 动画的尾帧。
    flip.cancelRunning();
    pointerId = event.pointerId;
    suppressClick = false;
    if (releaseTimer !== undefined) clearTimeout(releaseTimer);

    const hitItem =
      event.target instanceof Element ? event.target.closest<HTMLElement>('[data-item-id]') : null;
    externalItem.value = external ? item : null;
    sourceElement =
      external && event.currentTarget instanceof HTMLElement
        ? event.currentTarget
        : hitItem?.dataset.itemId === item.id
          ? hitItem
          : findItem(item.id);
    sourceArea = sourceElement?.closest<HTMLElement>(DROP_AREA_SELECTOR) ?? null;
    const rect = sourceElement?.getBoundingClientRect();
    grabSize.value = external ?? { width: rect?.width ?? 60, height: rect?.height ?? 60 };
    grabOffset = rect
      ? { x: event.clientX - rect.left, y: event.clientY - rect.top }
      : { x: 30, y: 30 };
    latestPreviewPoint = rect
      ? { x: rect.left, y: rect.top }
      : { x: event.clientX - grabOffset.x, y: event.clientY - grabOffset.y };
    if (external) {
      grabOffset = {
        x: rect?.width ? (grabOffset.x / rect.width) * external.width : external.width / 2,
        y: rect?.height ? (grabOffset.y / rect.height) * external.height : external.height / 2,
      };
      latestPreviewPoint = { x: event.clientX - grabOffset.x, y: event.clientY - grabOffset.y };
    }
    commitTargetOverride = undefined;
    commitMergeOverride = null;
    commitRejected = false;
    previewTargetId = null;
    previewPlan = undefined;
    collision.reset();
    targetArea = null;
    pointerPoint = { x: event.clientX, y: event.clientY };
    lastWidgetReorderAt = -Infinity;
    engine.begin(
      { id: item.id, type: item.type, container },
      { x: event.clientX, y: event.clientY, time: performance.now() },
      event.pointerType === 'touch' ? 'touch' : event.pointerType === 'pen' ? 'pen' : 'mouse',
    );
    window.addEventListener('pointermove', handleMove, { passive: false });
    window.addEventListener('touchmove', handleTouchMove, { passive: false });
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleCancel);
    window.addEventListener('keydown', handleKeydown, true);
    window.addEventListener('blur', handleBlur);
    window.addEventListener('scroll', handleScroll, true);
    window.addEventListener('resize', handleResize);
    return true;
  }

  function handleMove(event: PointerEvent): void {
    if (event.pointerId !== pointerId || pendingRelease) return;
    if (!engine.move({ x: event.clientX, y: event.clientY, time: performance.now() })) return;
    event.preventDefault();
    pointerPoint = { x: event.clientX, y: event.clientY };
    updateEdgeHold(pointerPoint);
    scheduleTargetUpdate();
  }

  function handleScroll(event: Event): void {
    if (!engine.isDragging) return;
    const scroller = event.target;
    if (
      !(scroller instanceof Element) ||
      [sourceArea, targetArea].some(
        (area) => area && (area.contains(scroller) || scroller.contains(area)),
      )
    )
      scheduleTargetUpdate();
  }

  function handleResize(): void {
    if (!engine.isDragging) return;
    geometryDirty = true;
    scheduleTargetUpdate();
  }

  /**
   * 浏览器接管手势后，pointermove 的 preventDefault 无法阻止原生触摸滚动。
   * 参考实现的 TouchSensor 监听 touchmove；这里同样处理，但只在 500ms 长按激活之后，
   * 这样快速滑动仍然用于翻页。
   */
  function handleTouchMove(event: TouchEvent): void {
    if (pointerId !== null && engine.isDragging) event.preventDefault();
  }

  function endPointer(): void {
    pointerId = null;
    pointerPoint = null;
    pendingRelease = null;
    reflowTask = null;
    geometryDirty = false;
    sourceElement = null;
    sourceArea = null;
    targetArea = null;
    originPageIndex = null;
    clearEdgeHold();
    edgeArmed = true;
    edgeCooldownUntil = 0;
    gridDrop.value = null;
    slotSnapshots.clear();
    if (targetFrame !== null) {
      cancelAnimationFrame(targetFrame);
      targetFrame = null;
    }
    if (widgetPreviewTimer !== undefined) {
      clearTimeout(widgetPreviewTimer);
      widgetPreviewTimer = undefined;
    }
    window.removeEventListener('pointermove', handleMove);
    window.removeEventListener('touchmove', handleTouchMove);
    window.removeEventListener('pointerup', handleUp);
    window.removeEventListener('pointercancel', handleCancel);
    window.removeEventListener('keydown', handleKeydown, true);
    window.removeEventListener('blur', handleBlur);
    window.removeEventListener('scroll', handleScroll, true);
    window.removeEventListener('resize', handleResize);
    if (!settling.value) externalItem.value = null;
    if (suppressClick)
      releaseTimer = setTimeout(() => {
        suppressClick = false;
      }, 0);
  }

  function handleUp(event: PointerEvent): void {
    if (event.pointerId !== pointerId || pendingRelease) return;
    if (targetFrame !== null) {
      cancelAnimationFrame(targetFrame);
      targetFrame = null;
    }
    pendingRelease = { x: event.clientX, y: event.clientY };
    finishPointerDrop();
  }

  function finishPointerDrop(): void {
    if (!pendingRelease) return;
    const subject = engine.activeSubject;
    const dragging = engine.isDragging && !!subject;
    const dropRect = dragging ? performTargetUpdate(pendingRelease, true) : null;
    if (dropRect === undefined) return;
    const shouldReturn = !externalItem.value || engine.target === null;
    const settleRect = dragging ? (dropRect ?? (shouldReturn ? sourceRect() : null)) : null;
    if (dragging) {
      if (engine.target !== null || previewTargetId !== null || previewPlan)
        snapshotForFlip(subject.id);
      settlementId = subject.id;
    }
    const fallbackRect = dropRect ? sourceRect() : settleRect;
    try {
      engine.end();
      beginSettlement(commitRejected ? fallbackRect : settleRect);
    } finally {
      previewTargetId = null;
      previewPlan = undefined;
      options.onFinish();
      endPointer();
    }
  }

  function cancel(reason: DragCancelReason): void {
    const wasDragging = engine.isDragging;
    suppressClick ||= wasDragging;
    const subject = engine.activeSubject;
    settlementId = subject?.id ?? null;
    // 取消的跨页拖拽要回到起始页，否则用户会停在空白的目标页。
    const restorePage =
      originPageIndex !== null && options.pageIndex?.() !== originPageIndex
        ? originPageIndex
        : null;
    // 回飞到来源槽位；取消的拖拽不能让残影在屏幕中间突然消失。
    const rect = subject ? sourceRect() : null;
    if (subject && wasDragging) snapshotForFlip(subject.id);
    engine.cancel(reason);
    if (wasDragging) beginSettlement(rect);
    else finishSettlement();
    previewTargetId = null;
    previewPlan = undefined;
    options.onFinish();
    originPageIndex = null;
    if (restorePage !== null) options.onPageRestore?.(restorePage);
  }

  function handleCancel(event: PointerEvent): void {
    if (event.pointerId !== pointerId) return;
    cancel('pointer-cancel');
    endPointer();
  }

  function handleBlur(): void {
    cancel('blur');
    endPointer();
  }

  function cancelPointerDrag(): void {
    if (pointerId === null) return;
    cancel('layout-change');
    endPointer();
  }

  function handleKeydown(event: KeyboardEvent): void {
    if (event.key !== 'Escape' || phase.value === 'idle' || event.isComposing) return;
    event.preventDefault();
    cancel('escape');
    endPointer();
  }

  function playFlip(): void {
    if (!flip.hasSnapshot) return;
    const elements = itemElements(flipAreas);
    flip.play((id) => {
      const element = elements.get(id);
      return element ? flipElement(element) : null;
    });
  }

  function sourceRect(): Rect | null {
    const subject = engine.activeSubject;
    const snapshot = sourceArea ? slotSnapshots.get(sourceArea) : null;
    const slot = subject ? snapshot?.slots.get(subject.id) : null;
    if (snapshot && slot) {
      const origin = snapshot.anchor.getBoundingClientRect();
      return { ...slot, left: slot.left + origin.left, top: slot.top + origin.top };
    }
    return sourceElement?.getBoundingClientRect() ?? null;
  }

  /**
   * 释放或取消：残影飞向目标槽位并淡出落位。
   * 位置（外层元素）与抬起效果（内层元素）使用**相同**时长与缓动，
   * 缩放、透明度和位移同时结束，不会在最后出现突跳。
   *
   * 生命周期由计时器驱动，绝不依赖 `animation.finish`/`cancel` 事件。
   * 新手势可在任意时刻取消进行中的落位，不会递归卸载新浮层。
   */
  function beginSettlement(rect: Rect | null): void {
    if (settlementId === null) return;

    if (targetFrame !== null) {
      cancelAnimationFrame(targetFrame);
      targetFrame = null;
    }
    stopEnterAnimations();
    applyPreviewPosition(latestPreviewPoint.x, latestPreviewPoint.y);
    settling.value = true;

    const element = previewElement;
    if (!element || prefersReducedMotion()) {
      // 减少动态效果或浮层缺失时必须立即结束：不播放动画，也不做人为延迟，
      // 否则残影会在屏幕上冻结一拍。
      finishSettlement();
      return;
    }

    const inner = previewInner();
    const from = element.style.transform;
    const to = rect ? `translate3d(${snap(rect.left)}px, ${snap(rect.top)}px, 0)` : from;
    const lift = liftScale();

    if (typeof element.animate !== 'function') {
      element.style.transition = `transform ${DROP_SETTLE_MS}ms ${DROP_SETTLE_EASING}, opacity ${DROP_SETTLE_MS}ms ease-out`;
      element.style.transform = to;
      element.style.opacity = '0';
      if (inner) {
        inner.style.transition = `scale ${DROP_SETTLE_MS}ms ${DROP_SETTLE_EASING}, opacity ${DROP_SETTLE_MS}ms ease-out`;
        inner.style.scale = String(PREVIEW_SETTLE_SCALE);
        inner.style.opacity = '0';
      }
      settlementTimer = setTimeout(finishSettlement, DROP_SETTLE_MS);
      return;
    }

    // `fill: forwards` 让最后一帧保持到 finishSettlement 取消它，
    // 避免 Vue 移除前的那一帧残影跳回指针位置。
    dropAnimation = element.animate(
      [
        { transform: from, opacity: 1 },
        { transform: to, opacity: 0 },
      ],
      { duration: DROP_SETTLE_MS, easing: DROP_SETTLE_EASING, fill: 'forwards' },
    );
    if (inner && typeof inner.animate === 'function') {
      dropInnerAnimation = inner.animate(
        [
          { scale: String(lift), opacity: PREVIEW_REST_OPACITY },
          { scale: String(PREVIEW_SETTLE_SCALE), opacity: 0 },
        ],
        { duration: DROP_SETTLE_MS, easing: DROP_SETTLE_EASING, fill: 'forwards' },
      );
    }
    settlementTimer = setTimeout(finishSettlement, DROP_SETTLE_MS);
  }

  function finishSettlement(): void {
    if (settlementTimer !== undefined) {
      clearTimeout(settlementTimer);
      settlementTimer = undefined;
    }
    stopDropAnimations();
    stopEnterAnimations();
    // 在元素仍绑定时清理 DOM，之后再让 `draggingId` 置空以触发 `v-if`。
    if (previewElement) {
      previewElement.style.removeProperty('transition');
      previewElement.style.removeProperty('transform');
      previewElement.style.opacity = '0';
      const inner = previewInner();
      if (inner) {
        inner.style.removeProperty('transition');
        inner.style.removeProperty('scale');
        inner.style.removeProperty('opacity');
      }
    }
    settlementId = null;
    animatedPreviewId = null;
    settling.value = false;
    draggingId.value = null;
    widgetSnapshot.value = null;
    externalItem.value = null;
  }

  // ---------------------------------------------------------------------------
  // 键盘拖拽：空格拿起，方向键移动目标，Enter 放下，Esc 取消。
  // ---------------------------------------------------------------------------

  function startKeyboardDrag(item: DesktopItem, container: DragSubject['container']): void {
    if (engine.currentPhase !== 'idle') return;
    const area = findItem(item.id)?.closest<HTMLElement>(DROP_AREA_SELECTOR);
    if (!area || !options.root.value?.contains(area)) return;

    finishSettlement();
    flip.cancelRunning();
    const rects = new Map<string, Rect>();
    for (const [id, element] of itemElements([area])) {
      const rect = toFlipRect(element.getBoundingClientRect());
      if (rect.width > 0 && rect.height > 0) rects.set(id, rect);
    }
    if (!rects.has(item.id)) return;
    // 预览会重排 DOM，方向键始终按拿起时的槽位移动。
    keyboardSlots = {
      rects,
      current: item.id,
      pageIndex: Number(area.dataset.pageDrop ?? options.pageIndex?.() ?? 0),
      exitDirection: null,
    };
    keyboardDrag.value = true;
    commitTargetOverride = undefined;
    commitMergeOverride = null;
    commitRejected = false;
    previewTargetId = null;
    previewPlan = undefined;
    engine.beginKeyboard({ id: item.id, type: item.type, container });
  }

  function findKeyboardTarget(direction: KeyboardDirection): string | null {
    const slots = keyboardSlots;
    const currentId = targetId.value;
    if (!slots || !currentId) return null;
    const step = direction === 'right' || direction === 'down' ? 1 : -1;
    const totalPages = options.totalPages?.() ?? 1;
    if (currentId.startsWith(PAGE_DROP_PREFIX)) {
      const nextPage = Number(currentId.slice(PAGE_DROP_PREFIX.length)) + step;
      if (nextPage === slots.pageIndex) return slots.current;
      return nextPage >= 0 && nextPage < totalPages ? PAGE_DROP_PREFIX + nextPage : null;
    }
    if (currentId === FOLDER_DROP_OUT_ID) {
      return direction === slots.exitDirection ? null : slots.current;
    }

    const box = slots.rects.get(currentId);
    if (!box) return null;
    const cx = box.left + box.width / 2;
    const cy = box.top + box.height / 2;
    const horizontal = direction === 'left' || direction === 'right';
    let best: { id: string; score: number } | null = null;
    for (const [id, candidate] of slots.rects) {
      if (id === currentId) continue;
      const dx = candidate.left + candidate.width / 2 - cx;
      const dy = candidate.top + candidate.height / 2 - cy;
      const primary = (horizontal ? dx : dy) * step;
      const perpendicular = Math.abs(horizontal ? dy : dx);
      if (primary <= 2 || perpendicular > Math.max(box.width, box.height) * 1.5) continue;
      const score = primary + perpendicular * 2;
      if (!best || score < best.score) best = { id, score };
    }
    if (best) return best.id;

    if (engine.activeSubject?.container === 'folder') {
      slots.exitDirection = direction;
      return FOLDER_DROP_OUT_ID;
    }
    // 分页轴上越过当前页边缘时跨到相邻页；交叉轴仍只在当前页内导航。
    const pageAxis = options.direction?.() ?? 'horizontal';
    const alongPageAxis = pageAxis === 'horizontal' ? horizontal : !horizontal;
    if (alongPageAxis) {
      const nextPage = slots.pageIndex + step;
      if (nextPage >= 0 && nextPage < totalPages) return PAGE_DROP_PREFIX + nextPage;
    }
    return null;
  }

  function moveKeyboardTarget(direction: KeyboardDirection): void {
    if (!keyboardSlots) return;
    const subject = engine.activeSubject;
    const nextId = findKeyboardTarget(direction);
    if (!subject || !nextId || nextId === targetId.value) return;
    if (keyboardSlots.rects.has(nextId)) {
      keyboardSlots.current = nextId;
    } else if (nextId.startsWith(PAGE_DROP_PREFIX)) {
      // 连续按分页轴方向键可以继续翻页；交叉轴停在当前页内。
      keyboardSlots.pageIndex = Number(nextId.slice(PAGE_DROP_PREFIX.length));
    }
    engine.setCandidate(nextId, options.lookupType(nextId), false);
    emitPreview(subject, keyboardSlots.rects.has(nextId) && nextId !== subject.id ? nextId : null);
  }

  function commitKeyboardDrag(intoFolder = false): void {
    const subject = engine.activeSubject;
    if (!keyboardDrag.value || !subject) return;
    const target = targetId.value;
    commitTargetOverride = target === subject.id ? null : target;
    // 在文件夹上按 Enter 放入其中；Shift+Enter 保留文件夹的排序槽位。
    commitMergeOverride =
      intoFolder &&
      target &&
      target !== subject.id &&
      canMergeFromPage(subject) &&
      options.lookupType(target) === 'folder'
        ? target
        : null;
    try {
      snapshotForFlip(subject.id);
      engine.end();
    } finally {
      commitTargetOverride = undefined;
      commitMergeOverride = null;
      previewTargetId = null;
      previewPlan = undefined;
      options.onFinish();
    }
  }

  function cancelKeyboardDrag(): void {
    if (!keyboardDrag.value) return;
    cancel('escape');
    finishSettlement();
  }

  function consumeClickSuppression(): boolean {
    if (!suppressClick) return false;
    suppressClick = false;
    return true;
  }

  onBeforeUnmount(() => {
    cancel('unmount');
    endPointer();
    if (targetFrame !== null) cancelAnimationFrame(targetFrame);
    finishSettlement();
    if (releaseTimer !== undefined) clearTimeout(releaseTimer);
    flip.clear();
  });

  return {
    isDragging,
    isKeyboardDragging,
    draggingId,
    draggingItem,
    targetId,
    gridDrop,
    mergeTargetId,
    previewStyle,
    widgetSnapshot,
    bindWidgetSnapshot,
    settling,
    bindPreviewElement,
    onPointerDown,
    cancelPointerDrag,
    snapshotForFlip,
    playFlip,
    refreshAfterPageChange,
    startKeyboardDrag,
    moveKeyboardTarget,
    commitKeyboardDrag,
    cancelKeyboardDrag,
    consumeClickSuppression,
  };
}
