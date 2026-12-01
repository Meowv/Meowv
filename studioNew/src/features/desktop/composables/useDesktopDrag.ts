import { computed, onBeforeUnmount, ref, type Ref } from 'vue'
import type { DesktopItem, DesktopItemType } from '@/types/desktop'
import {
  COLLISION_DISTANCE_COEFFICIENT,
  CollisionEngine,
  FOLDER_DROP_OUT_ID,
  FOLDER_OVERLAP_THRESHOLD,
  PAGE_DROP_PREFIX,
  nearestCandidates,
  overlapRatio,
  type Rect,
} from '../engine/collisionEngine'
import { DragEngine, type DragCancelReason, type DragPhase, type DragSubject } from '../engine/dragEngine'
import { FlipManager, toFlipRect } from '../engine/flipAnimation'

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

export type KeyboardDirection = 'up' | 'down' | 'left' | 'right'

/**
 * 整个手势共用一条动画时间线。参数由 WAAPI 关键帧与 CSS 占位符落位（desktop.css）共享，
 * 保证两层同时结束。
 */
const DROP_SETTLE_MS = 250
const DROP_SETTLE_EASING = 'cubic-bezier(0.18, 0.67, 0.6, 1.22)'
const PREVIEW_ENTER_MS = 160
const PREVIEW_ENTER_EASING = 'cubic-bezier(0.2, 0.9, 0.3, 1)'

/** 拿起动画：从略小放大到轻微抬起，不做突兀弹跳。 */
const PREVIEW_ENTER_SCALE = 0.94
const PREVIEW_LIFT_SCALE_ICON = 1.1
const PREVIEW_LIFT_SCALE_WIDGET = 1.02
const PREVIEW_SETTLE_SCALE = 0.98
/** 浮层静止时的透明度/缩放；集中定义以便 CSS 与 WAAPI 共用同一来源。 */
const PREVIEW_REST_OPACITY = 0.9

/** 多格组件的参考节流：重排间隔至少 150ms，并带循环保护。 */
const WIDGET_REORDER_INTERVAL_MS = 150
const WIDGET_REORDER_HISTORY = 4

/** 半像素对齐让预览保持清晰，同时避免快速移动时出现整像素抖动。 */
function snap(value: number): number {
  return Math.round(value * 2) / 2
}

type CommitTarget =
  | { kind: 'reorder' | 'into-folder' | 'merge-folder'; targetId: string }
  | { kind: 'to-page'; pageIndex: number }
  | { kind: 'folder-out' | 'none' }

interface UseDesktopDragOptions {
  root: Ref<HTMLElement | null>
  lookupType: (id: string) => DesktopItemType | null
  lookupItem: (id: string) => DesktopItem | null
  onCommit: (subject: DragSubject, target: CommitTarget) => void
  onPreview: (subject: DragSubject, targetId: string | null) => void
  onFinish: () => void
  /** 仅键盘导航用于前往上一页/下一页。 */
  pageIndex?: () => number
  totalPages?: () => number
}

export function useDesktopDrag(options: UseDesktopDragOptions) {
  const phase = ref<DragPhase>('idle')
  const draggingId = ref<string | null>(null)
  const targetId = ref<string | null>(null)
  const mergeTargetId = ref<string | null>(null)
  const grabSize = ref({ width: 0, height: 0 })
  const settling = ref(false)
  const collision = new CollisionEngine()
  const flip = new FlipManager()

  let pointerId: number | null = null
  let suppressClick = false
  let releaseTimer: ReturnType<typeof setTimeout> | undefined
  let targetArea: Element | null = null
  let grabOffset = { x: 0, y: 0 }
  let latestPreviewPoint = { x: 0, y: 0 }
  let previewElement: HTMLElement | null = null
  /** 同一浮层元素被新项复用时，防止重复播放拿起动画。 */
  let animatedPreviewId: string | null = null
  let dropAnimation: Animation | null = null
  let dropInnerAnimation: Animation | null = null
  let enterAnimation: Animation | null = null
  let liftEnterAnimation: Animation | null = null
  let settlementTimer: ReturnType<typeof setTimeout> | undefined
  let settlementId: string | null = null
  let immediateTargetId: string | null = null
  /** 碰撞计算按 rAF 节流：高频鼠标的 pointermove 比帧率更快。 */
  let targetFrame: number | null = null
  let pendingPointer: { x: number; y: number } | null = null
  let lastWidgetReorderAt = 0
  const recentWidgetReorders: string[] = []
  /** 候选矩形按放置区在整个手势中冻结（布局只通过 FLIP 变化）。 */
  let areaTargets: Array<{ id: string; rect: Rect }> | null = null
  let commitTargetOverride: string | null | undefined
  let commitMergeOverride: string | null = null
  let previewTargetId: string | null = null
  const keyboardDrag = ref(false)
  const originalRects = new Map<string, Rect>()

  const engine = new DragEngine({
    onPhaseChange: (next) => {
      phase.value = next
      if (next === 'idle') {
        keyboardDrag.value = false
        targetId.value = null
        mergeTargetId.value = null
        if (settlementId === null) draggingId.value = null
      }
    },
    onStart: (subject) => {
      captureLayout(subject.id)
      draggingId.value = subject.id
      // 同一 tick 内开始新手势时 Vue 仍保留旧浮层，ref 回调不会再次执行。
      // 这里也重放拿起逻辑；id 守卫可避免元素全新挂载时动画执行两次。
      playPreviewEnter()
    },
    onTargetChange: (id) => { targetId.value = id },
    onMergeArm: (id) => { mergeTargetId.value = id },
    onCommit: (id) => {
      const subject = engine.activeSubject
      if (!subject) return
      suppressClick = true
      options.onCommit(
        subject,
        resolveTarget(
          commitTargetOverride === undefined ? id : commitTargetOverride,
          commitMergeOverride ?? engine.mergeTarget,
        ),
      )
    },
    onCancel: () => flip.clear(),
  })

  const draggingItem = computed(() => draggingId.value ? options.lookupItem(draggingId.value) : null)
  const isDragging = computed(() => phase.value === 'dragging' || phase.value === 'targeting')
  const isKeyboardDragging = computed(() => keyboardDrag.value && isDragging.value)
  const previewStyle = computed(() => ({
    left: '0px',
    top: '0px',
    width: `${grabSize.value.width}px`,
    height: `${grabSize.value.height}px`,
  }))

  /**
   * 一次几何测量同时供两个消费者使用。`getBoundingClientRect` 会触发同步布局，
   * 每个手势测两次（冻结放置槽一次、FLIP 初始状态一次）在低端设备上有明显开销。
   */
  function measureItems(): Array<[string, Rect]> {
    const entries: Array<[string, Rect]> = []
    options.root.value?.querySelectorAll<HTMLElement>('[data-item-id]').forEach((element) => {
      if (element.dataset.itemId) entries.push([element.dataset.itemId, toFlipRect(element.getBoundingClientRect())])
    })
    return entries
  }

  /** 手势期间冻结槽位身份；FLIP 只移动视觉，不改变放置语义。 */
  function captureLayout(excludeId: string): void {
    const entries = measureItems()
    originalRects.clear()
    for (const [id, rect] of entries) originalRects.set(id, rect)
    flip.snapshot(entries, new Set([excludeId]))
  }

  function snapshotForFlip(excludeId: string): void {
    flip.snapshot(measureItems(), new Set([excludeId]))
  }

  function resolveTarget(id: string | null, mergeId: string | null): CommitTarget {
    if (!id) return { kind: 'none' }
    if (id === FOLDER_DROP_OUT_ID) return { kind: 'folder-out' }
    if (id.startsWith(PAGE_DROP_PREFIX)) {
      return { kind: 'to-page', pageIndex: Number(id.slice(PAGE_DROP_PREFIX.length)) }
    }
    if (mergeId === id) {
      const type = options.lookupType(id)
      if (type === 'folder') return { kind: 'into-folder', targetId: id }
      if (type === 'link') return { kind: 'merge-folder', targetId: id }
    }
    return { kind: 'reorder', targetId: id }
  }

  function applyPreviewPosition(x: number, y: number): void {
    if (!previewElement) return
    previewElement.style.transform = `translate3d(${snap(x)}px, ${snap(y)}px, 0)`
  }

  /** 抬起层是浮层的第一个子元素，所有缩放/透明度都作用在它上面。 */
  function previewInner(): HTMLElement | null {
    const inner = previewElement?.firstElementChild
    return inner instanceof HTMLElement ? inner : null
  }

  function liftScale(): number {
    return draggingItem.value?.type === 'widget' ? PREVIEW_LIFT_SCALE_WIDGET : PREVIEW_LIFT_SCALE_ICON
  }

  /** 取消动画且不触发任何生命周期回调（未注册 finish/cancel 监听器）。 */
  function stopEnterAnimations(): void {
    enterAnimation?.cancel()
    enterAnimation = null
    liftEnterAnimation?.cancel()
    liftEnterAnimation = null
  }

  function stopDropAnimations(): void {
    dropAnimation?.cancel()
    dropAnimation = null
    dropInnerAnimation?.cancel()
    dropInnerAnimation = null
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
    const element = previewElement
    const id = draggingId.value
    if (!element || !id || animatedPreviewId === id) return
    animatedPreviewId = id
    stopDropAnimations()
    stopEnterAnimations()
    element.style.opacity = '1'
    applyPreviewPosition(latestPreviewPoint.x, latestPreviewPoint.y)

    const inner = previewInner()
    const lift = liftScale()
    if (inner) {
      // 内联静止状态 = 拿起动画的最后一帧，也是落位动画的第一帧。
      // 拿起动画没有 `fill: forwards`，结束后会精确回到这些值。
      inner.style.scale = String(lift)
      inner.style.opacity = String(PREVIEW_REST_OPACITY)
    }
    if (prefersReducedMotion() || typeof element.animate !== 'function') return

    enterAnimation = element.animate(
      [{ opacity: 0 }, { opacity: 1 }],
      { duration: PREVIEW_ENTER_MS, easing: PREVIEW_ENTER_EASING },
    )
    if (inner && typeof inner.animate === 'function') {
      liftEnterAnimation = inner.animate(
        [
          { scale: String(PREVIEW_ENTER_SCALE), opacity: 0 },
          { scale: String(lift), opacity: PREVIEW_REST_OPACITY },
        ],
        { duration: PREVIEW_ENTER_MS, easing: PREVIEW_ENTER_EASING },
      )
    }
  }

  function bindPreviewElement(element: unknown): void {
    previewElement = element instanceof HTMLElement ? element : null
    if (!previewElement) {
      animatedPreviewId = null
      return
    }
    playPreviewEnter()
  }

  function emitPreview(subject: DragSubject, targetId: string | null): void {
    if (targetId === previewTargetId) return
    previewTargetId = targetId
    options.onPreview(subject, targetId)
  }

  function setZone(id: string | null): void {
    collision.reset()
    targetArea = null
    areaTargets = null
    immediateTargetId = id
    engine.setCandidate(id, null, false)
    if (engine.activeSubject) {
      emitPreview(engine.activeSubject, null)
    }
  }

  /**
   * 碰撞解析每帧最多一次。游戏鼠标的指针事件可达帧率 2~4 倍，
   * 过去每个样本都会触发 elementFromPoint 和完整矩形扫描。
   */
  function scheduleTargetUpdate(x: number, y: number): void {
    pendingPointer = { x, y }
    if (targetFrame !== null) return
    targetFrame = requestAnimationFrame(() => {
      targetFrame = null
      const point = pendingPointer
      pendingPointer = null
      if (point) performTargetUpdate(point.x, point.y)
    })
  }

  function performTargetUpdate(clientX: number, clientY: number): void {
    const subject = engine.activeSubject
    const root = options.root.value
    if (!subject || !root) return
    // 像素跟踪与碰撞在**同一帧**完成。推迟到第二个 rAF 会让残影永远比指针晚一帧；
    // 先做命中检测也避免在 `elementFromPoint` 之前写 transform 引发强制样式刷新。
    const hit = document.elementFromPoint(clientX, clientY)
    latestPreviewPoint = { x: clientX - grabOffset.x, y: clientY - grabOffset.y }
    applyPreviewPosition(latestPreviewPoint.x, latestPreviewPoint.y)
    const pageTarget = hit?.closest<HTMLElement>('[data-page-target]')
    const page = hit?.closest<HTMLElement>('[data-page-drop]')
    const folder = hit?.closest('[data-folder-panel]')

    if (subject.container === 'folder' && !folder) {
      setZone(FOLDER_DROP_OUT_ID)
      return
    }
    if (pageTarget && root.contains(pageTarget)) {
      setZone(PAGE_DROP_PREFIX + pageTarget.dataset.pageTarget)
      return
    }

    const area = subject.container === 'folder' ? folder : page
    if (!area || !root.contains(area)) {
      setZone(null)
      return
    }
    if (targetArea !== area) {
      collision.reset()
      targetArea = area
      areaTargets = null
    }

    const fallback = page ? PAGE_DROP_PREFIX + page.dataset.pageDrop : null
    const rect: Rect = {
      left: clientX - grabOffset.x,
      top: clientY - grabOffset.y,
      width: grabSize.value.width,
      height: grabSize.value.height,
    }
    if (areaTargets === null) {
      areaTargets = [...area.querySelectorAll<HTMLElement>('[data-item-id]')]
        .filter((element) => element.dataset.itemId && element.dataset.itemId !== subject.id)
        .map((element) => ({
          id: element.dataset.itemId!,
          rect: originalRects.get(element.dataset.itemId!) ?? toFlipRect(element.getBoundingClientRect()),
        }))
    }
    const targets = areaTargets
    const candidates = nearestCandidates(rect, targets)
      .filter((candidate) => candidate.distance <= Math.max(rect.width, rect.height) * COLLISION_DISTANCE_COEFFICIENT)
    const top = collision.resolve(candidates, {
      activeRect: rect,
      draggedType: subject.type,
      lookupType: options.lookupType,
      now: performance.now(),
    })[0]
    const incomingId = top?.id ?? fallback
    // 多格组件会大幅改变网格。没有参考实现的额外节流与循环保护时，
    // 每次重排后立刻出现新碰撞目标，图标来回跳动（A→B→C→A），看起来像卡顿。
    if (subject.type === 'widget' && top && top.id !== engine.target) {
      const now = performance.now()
      const reorderKey = `${subject.id}->${top.id}`
      if (now - lastWidgetReorderAt < WIDGET_REORDER_INTERVAL_MS || recentWidgetReorders.includes(reorderKey)) return
      lastWidgetReorderAt = now
      recentWidgetReorders.push(reorderKey)
      if (recentWidgetReorders.length > WIDGET_REORDER_HISTORY) recentWidgetReorders.shift()
    }
    immediateTargetId = incomingId
    const covers = overlapRatio(rect, targets.find(({ id }) => top?.id === id)?.rect ?? null)
    const canMerge = !folder && covers >= FOLDER_OVERLAP_THRESHOLD
      && subject.type !== 'widget' && subject.type !== 'folder' && subject.container === 'page'
      && (top && ['link', 'folder'].includes(options.lookupType(top.id) ?? ''))
    engine.setCandidate(
      top?.id ?? fallback,
      top ? options.lookupType(top.id) : null,
      Boolean(canMerge),
    )
    emitPreview(
      subject,
      canMerge || !page || folder ? null : top?.id ?? null,
    )
  }

  function onPointerDown(event: PointerEvent, item: DesktopItem, container: DragSubject['container']): void {
    if (event.button !== 0 || !event.isPrimary || pointerId !== null) return
    finishSettlement()
    // 新的按下事件必须测量真实布局，而不是上一次 FLIP 动画的尾帧。
    flip.cancelRunning()
    pointerId = event.pointerId
    suppressClick = false
    if (releaseTimer !== undefined) clearTimeout(releaseTimer)

    const element = (event.target as Element | null)?.closest('[data-item-id]')
    const rect = element?.getBoundingClientRect()
    grabSize.value = { width: rect?.width ?? 60, height: rect?.height ?? 60 }
    grabOffset = rect ? { x: event.clientX - rect.left, y: event.clientY - rect.top } : { x: 30, y: 30 }
    latestPreviewPoint = rect
      ? { x: rect.left, y: rect.top }
      : { x: event.clientX - grabOffset.x, y: event.clientY - grabOffset.y }
    immediateTargetId = null
    commitTargetOverride = undefined
    commitMergeOverride = null
    previewTargetId = null
    collision.reset()
    targetArea = null
    areaTargets = null
    pendingPointer = null
    lastWidgetReorderAt = 0
    recentWidgetReorders.length = 0
    if (targetFrame !== null) {
      cancelAnimationFrame(targetFrame)
      targetFrame = null
    }
    engine.begin(
      { id: item.id, type: item.type, container },
      { x: event.clientX, y: event.clientY, time: performance.now() },
      event.pointerType === 'touch' ? 'touch' : event.pointerType === 'pen' ? 'pen' : 'mouse',
    )
    window.addEventListener('pointermove', handleMove, { passive: false })
    window.addEventListener('touchmove', handleTouchMove, { passive: false })
    window.addEventListener('pointerup', handleUp)
    window.addEventListener('pointercancel', handleCancel)
    window.addEventListener('keydown', handleKeydown, true)
    window.addEventListener('blur', handleBlur)
  }

  function handleMove(event: PointerEvent): void {
    if (event.pointerId !== pointerId) return
    if (!engine.move({ x: event.clientX, y: event.clientY, time: performance.now() })) return
    event.preventDefault()
    scheduleTargetUpdate(event.clientX, event.clientY)
  }

  /**
   * 浏览器接管手势后，pointermove 的 preventDefault 无法阻止原生触摸滚动。
   * 参考实现的 TouchSensor 监听 touchmove；这里同样处理，但只在 500ms 长按激活之后，
   * 这样快速滑动仍然用于翻页。
   */
  function handleTouchMove(event: TouchEvent): void {
    if (pointerId !== null && engine.isDragging) event.preventDefault()
  }

  function endPointer(): void {
    pointerId = null
    window.removeEventListener('pointermove', handleMove)
    window.removeEventListener('touchmove', handleTouchMove)
    window.removeEventListener('pointerup', handleUp)
    window.removeEventListener('pointercancel', handleCancel)
    window.removeEventListener('keydown', handleKeydown, true)
    window.removeEventListener('blur', handleBlur)
    if (suppressClick) releaseTimer = setTimeout(() => { suppressClick = false }, 0)
  }

  function handleUp(event: PointerEvent): void {
    if (event.pointerId !== pointerId) return
    if (targetFrame !== null) {
      cancelAnimationFrame(targetFrame)
      targetFrame = null
      pendingPointer = null
    }
    // 最后一个采样点同步解析，保证提交与回飞使用同一坐标。
    if (engine.isDragging) performTargetUpdate(event.clientX, event.clientY)
    const subject = engine.activeSubject
    const dropTargetId = immediateTargetId
    const settleRect = settleRectFor(subject?.id ?? '', dropTargetId)
    settlementId = subject?.id ?? null
    try {
      commitTargetOverride = dropTargetId
      engine.end()
      beginSettlement(settleRect)
    } finally {
      commitTargetOverride = undefined
      previewTargetId = null
      options.onFinish()
      endPointer()
    }
  }

  function cancel(reason: DragCancelReason): void {
    const wasDragging = engine.isDragging
    suppressClick ||= wasDragging
    const subject = engine.activeSubject
    settlementId = subject?.id ?? null
    // 回飞到来源槽位；取消的拖拽不能让残影在屏幕中间突然消失。
    const rect = subject ? settleRectFor(subject.id, null) : null
    engine.cancel(reason)
    if (wasDragging) beginSettlement(rect)
    else finishSettlement()
    previewTargetId = null
    options.onFinish()
  }

  function handleCancel(event: PointerEvent): void {
    if (event.pointerId !== pointerId) return
    cancel('pointer-cancel')
    endPointer()
  }

  function handleBlur(): void {
    cancel('blur')
    endPointer()
  }

  function handleKeydown(event: KeyboardEvent): void {
    if (event.key !== 'Escape' || phase.value === 'idle' || event.isComposing) return
    event.preventDefault()
    cancel('escape')
  }

  function playFlip(): void {
    flip.play((id) => options.root.value?.querySelector<HTMLElement>(`[data-item-id="${CSS.escape(id)}"]`) ?? null)
  }

  function settleRectFor(subjectId: string, acceptedId: string | null): DOMRect | null {
    const root = options.root.value
    if (!root) return null
    if (acceptedId && !acceptedId.startsWith(PAGE_DROP_PREFIX)) {
      const target = root.querySelector<HTMLElement>(`[data-item-id="${CSS.escape(acceptedId)}"]`)
      if (target) return target.getBoundingClientRect()
    }
    return root.querySelector<HTMLElement>(`[data-item-id="${CSS.escape(subjectId)}"]`)?.getBoundingClientRect() ?? null
  }

  /**
   * 释放或取消：残影飞向目标槽位并淡出落位。
   * 位置（外层元素）与抬起效果（内层元素）使用**相同**时长与缓动，
   * 缩放、透明度和位移同时结束，不会在最后出现突跳。
   *
   * 生命周期由计时器驱动，绝不依赖 `animation.finish`/`cancel` 事件。
   * 新手势可在任意时刻取消进行中的落位，不会递归卸载新浮层。
   */
  function beginSettlement(rect: DOMRect | null): void {
    if (settlementId === null) return

    if (targetFrame !== null) {
      cancelAnimationFrame(targetFrame)
      targetFrame = null
      pendingPointer = null
    }
    stopEnterAnimations()
    applyPreviewPosition(latestPreviewPoint.x, latestPreviewPoint.y)
    settling.value = true

    const element = previewElement
    if (!element || prefersReducedMotion()) {
      // 减少动态效果或浮层缺失时必须立即结束：不播放动画，也不做人为延迟，
      // 否则残影会在屏幕上冻结一拍。
      finishSettlement()
      return
    }

    const inner = previewInner()
    const from = element.style.transform
    const to = rect ? `translate3d(${snap(rect.left)}px, ${snap(rect.top)}px, 0)` : from
    const lift = liftScale()

    if (typeof element.animate !== 'function') {
      element.style.transition = `transform ${DROP_SETTLE_MS}ms ${DROP_SETTLE_EASING}, opacity ${DROP_SETTLE_MS}ms ease-out`
      element.style.transform = to
      element.style.opacity = '0'
      if (inner) {
        inner.style.transition = `scale ${DROP_SETTLE_MS}ms ${DROP_SETTLE_EASING}, opacity ${DROP_SETTLE_MS}ms ease-out`
        inner.style.scale = String(PREVIEW_SETTLE_SCALE)
        inner.style.opacity = '0'
      }
      settlementTimer = setTimeout(finishSettlement, DROP_SETTLE_MS)
      return
    }

    // `fill: forwards` 让最后一帧保持到 finishSettlement 取消它，
    // 避免 Vue 移除前的那一帧残影跳回指针位置。
    dropAnimation = element.animate(
      [
        { transform: from, opacity: 1 },
        { transform: to, opacity: 0 },
      ],
      { duration: DROP_SETTLE_MS, easing: DROP_SETTLE_EASING, fill: 'forwards' },
    )
    if (inner && typeof inner.animate === 'function') {
      dropInnerAnimation = inner.animate(
        [
          { scale: String(lift), opacity: PREVIEW_REST_OPACITY },
          { scale: String(PREVIEW_SETTLE_SCALE), opacity: 0 },
        ],
        { duration: DROP_SETTLE_MS, easing: DROP_SETTLE_EASING, fill: 'forwards' },
      )
    }
    settlementTimer = setTimeout(finishSettlement, DROP_SETTLE_MS)
  }

  function finishSettlement(): void {
    if (settlementTimer !== undefined) {
      clearTimeout(settlementTimer)
      settlementTimer = undefined
    }
    stopDropAnimations()
    stopEnterAnimations()
    // 在元素仍绑定时清理 DOM，之后再让 `draggingId` 置空以触发 `v-if`。
    if (previewElement) {
      previewElement.style.removeProperty('transition')
      previewElement.style.removeProperty('transform')
      previewElement.style.opacity = '0'
      const inner = previewInner()
      if (inner) {
        inner.style.removeProperty('transition')
        inner.style.removeProperty('scale')
        inner.style.removeProperty('opacity')
      }
    }
    settlementId = null
    animatedPreviewId = null
    settling.value = false
    draggingId.value = null
  }

  // ---------------------------------------------------------------------------
  // 键盘拖拽：空格拿起，方向键移动目标，Enter 放下，Esc 取消。
  // ---------------------------------------------------------------------------

  function startKeyboardDrag(item: DesktopItem, container: DragSubject['container']): void {
    if (engine.currentPhase !== 'idle') return
    keyboardDrag.value = true
    suppressClick = true
    commitTargetOverride = undefined
    commitMergeOverride = null
    previewTargetId = null
    engine.beginKeyboard({ id: item.id, type: item.type, container })
  }

  function findKeyboardTarget(direction: KeyboardDirection): string | null {
    const root = options.root.value
    const currentId = targetId.value
    if (!root || !currentId) return null
    const current = root.querySelector<HTMLElement>(`[data-item-id="${CSS.escape(currentId)}"]`)
    if (!current) return null
    const box = current.getBoundingClientRect()
    const cx = box.left + box.width / 2
    const cy = box.top + box.height / 2
    const area = current.closest<HTMLElement>('[data-page-drop], [data-folder-panel]') ?? root
    const result: { best: { id: string; score: number } | null } = { best: null }
    area.querySelectorAll<HTMLElement>('[data-item-id]').forEach((element) => {
      const id = element.dataset.itemId
      if (!id || element === current || !element.offsetParent) return
      const candidate = element.getBoundingClientRect()
      const dx = candidate.left + candidate.width / 2 - cx
      const dy = candidate.top + candidate.height / 2 - cy
      const primary = direction === 'right' ? dx : direction === 'left' ? -dx : direction === 'down' ? dy : -dy
      const perpendicular = direction === 'left' || direction === 'right' ? Math.abs(dy) : Math.abs(dx)
      if (primary <= 2 || perpendicular > Math.max(box.width, box.height) * 1.5) return
      const score = primary + perpendicular * 2
      if (result.best === null || score < result.best.score) result.best = { id, score }
    })
    if (result.best) return result.best.id

    // 当前区域内没有邻居：等价于指针悬停页面边缘或文件夹背景，
    // 因此复用与指针路径相同的提交目标。
    const subject = engine.activeSubject
    if (subject?.container === 'folder') return FOLDER_DROP_OUT_ID
    const pageArea = current.closest<HTMLElement>('[data-page-drop]')
    const currentPage = pageArea ? Number(pageArea.dataset.pageDrop) : options.pageIndex?.() ?? 0
    if (pageArea) {
      const forward = direction === 'right' || direction === 'down'
      const nextPage = currentPage + (forward ? 1 : -1)
      const total = options.totalPages?.() ?? 1
      if (nextPage >= 0 && nextPage < total) return PAGE_DROP_PREFIX + nextPage
    }
    return null
  }

  function moveKeyboardTarget(direction: KeyboardDirection): void {
    if (!keyboardDrag.value) return
    const subject = engine.activeSubject
    const nextId = findKeyboardTarget(direction)
    if (!subject || !nextId || nextId === targetId.value) return
    engine.setCandidate(nextId, options.lookupType(nextId), false)
    emitPreview(subject, nextId)
  }

  function commitKeyboardDrag(intoFolder = false): void {
    if (!keyboardDrag.value) return
    keyboardDrag.value = false
    const target = targetId.value
    commitTargetOverride = target
    // 在文件夹上按 Enter 放入其中；Shift+Enter 保留文件夹的排序槽位。
    commitMergeOverride = intoFolder && target && options.lookupType(target) === 'folder' ? target : null
    try {
      engine.end()
    } finally {
      commitTargetOverride = undefined
      commitMergeOverride = null
      options.onFinish()
    }
  }

  function cancelKeyboardDrag(): void {
    if (!keyboardDrag.value) return
    keyboardDrag.value = false
    suppressClick = true
    engine.cancel('escape')
    options.onFinish()
  }

  function consumeClickSuppression(): boolean {
    if (!suppressClick) return false
    suppressClick = false
    return true
  }

  onBeforeUnmount(() => {
    cancel('unmount')
    endPointer()
    if (targetFrame !== null) cancelAnimationFrame(targetFrame)
    finishSettlement()
    if (releaseTimer !== undefined) clearTimeout(releaseTimer)
    flip.clear()
  })

  return {
    isDragging,
    isKeyboardDragging,
    draggingId,
    draggingItem,
    targetId,
    mergeTargetId,
    previewStyle,
    settling,
    bindPreviewElement,
    onPointerDown,
    snapshotForFlip,
    playFlip,
    startKeyboardDrag,
    moveKeyboardTarget,
    commitKeyboardDrag,
    cancelKeyboardDrag,
    consumeClickSuppression,
  }
}
