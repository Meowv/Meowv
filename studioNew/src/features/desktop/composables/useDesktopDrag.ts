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
 * One animation timeline for the whole gesture. The values are shared by WAAPI keyframes and the
 * CSS placeholder settle (desktop.css), so both layers finish together.
 */
const DROP_SETTLE_MS = 250
const DROP_SETTLE_EASING = 'cubic-bezier(0.18, 0.67, 0.6, 1.22)'
const PREVIEW_ENTER_MS = 160
const PREVIEW_ENTER_EASING = 'cubic-bezier(0.2, 0.9, 0.3, 1)'

/** Pickup: grow from slightly small to a gentle lift, never a pop. */
const PREVIEW_ENTER_SCALE = 0.94
const PREVIEW_LIFT_SCALE_ICON = 1.1
const PREVIEW_LIFT_SCALE_WIDGET = 1.02
const PREVIEW_SETTLE_SCALE = 0.98
/** Resting opacity/scale of the overlay; kept here so CSS and WAAPI share one source of truth. */
const PREVIEW_REST_OPACITY = 0.9

/** Reference throttling for multi-cell widgets: 150ms minimum between reorders + cycle guard. */
const WIDGET_REORDER_INTERVAL_MS = 150
const WIDGET_REORDER_HISTORY = 4

/** Half-pixel snapping keeps the preview sharp without whole-pixel jitter on fast moves. */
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
  /** Used only by keyboard navigation to reach the previous/next page. */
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
  /** Guards against replaying pickup when the same overlay element is reused for a new item. */
  let animatedPreviewId: string | null = null
  let dropAnimation: Animation | null = null
  let dropInnerAnimation: Animation | null = null
  let enterAnimation: Animation | null = null
  let liftEnterAnimation: Animation | null = null
  let settlementTimer: ReturnType<typeof setTimeout> | undefined
  let settlementId: string | null = null
  let immediateTargetId: string | null = null
  /** Collision work is rAF-throttled: high-frequency mice emit pointermove faster than frames. */
  let targetFrame: number | null = null
  let pendingPointer: { x: number; y: number } | null = null
  let lastWidgetReorderAt = 0
  const recentWidgetReorders: string[] = []
  /** Candidate rects are frozen per drop zone for the whole gesture (layout only changes via FLIP). */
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
      // Vue keeps the old overlay mounted when the next gesture starts in the same tick, so the
      // ref callback does not run again. Replay pickup here as well; the id guard prevents a
      // double animation when the element is mounted fresh.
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
   * One geometry pass feeds both consumers. `getBoundingClientRect` forces a synchronous layout,
   * so doing it twice per gesture (once for the frozen drop slots, once for the FLIP first state)
   * was a measurable cost on low-end devices.
   */
  function measureItems(): Array<[string, Rect]> {
    const entries: Array<[string, Rect]> = []
    options.root.value?.querySelectorAll<HTMLElement>('[data-item-id]').forEach((element) => {
      if (element.dataset.itemId) entries.push([element.dataset.itemId, toFlipRect(element.getBoundingClientRect())])
    })
    return entries
  }

  /** Freeze slot identities for the gesture; FLIP moves the visuals, not the drop semantics. */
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

  /** The lift layer is the first child of the overlay; all scale/opacity lives on it. */
  function previewInner(): HTMLElement | null {
    const inner = previewElement?.firstElementChild
    return inner instanceof HTMLElement ? inner : null
  }

  function liftScale(): number {
    return draggingItem.value?.type === 'widget' ? PREVIEW_LIFT_SCALE_WIDGET : PREVIEW_LIFT_SCALE_ICON
  }

  /** Cancel animations without running any lifecycle callback (no finish/cancel listeners exist). */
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
   * The preview renders only after activation. Position updates stay imperative after this first
   * paint: making every pointermove reactive re-renders the whole desktop and the overlay lags.
   *
   * Scale, opacity and shadow are driven by ONE WAAPI timeline. The template never toggles a
   * `scale-*` class (Tailwind v4 writes the standalone `scale` property, which `transition-transform`
   * does not animate) and never registers a finish/cancel listener, so picking up a new item while
   * the previous one settles cannot cancel it into an unmount.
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
      // Inline resting state = the last keyframe of pickup and the first keyframe of settle.
      // With no `fill: forwards` on pickup, the animation resolves back to exactly these values.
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
   * Collision resolution runs at most once per frame. The pointer stream can be 2-4× the frame
   * rate on gaming mice, and every sample used to trigger elementFromPoint + a full rect scan.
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
    // Pixel tracking happens in the SAME frame as collision. Deferring it to a second rAF made the
    // ghost permanently one frame behind the pointer; hit-testing first also avoids a forced style
    // flush caused by writing the transform before `elementFromPoint`.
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
    // Multi-cell widgets reshuffle the grid dramatically. Without the reference's extra throttle
    // and cycle guard, a new collision target appears immediately after every reorder and the
    // icons ping-pong (A→B→C→A), which reads as stutter.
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
    // A fresh pointer-down must measure layout, not the tail of a previous FLIP animation.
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
   * Pointermove preventDefault cannot stop native touch scrolling once the browser owns the
   * gesture. The reference TouchSensor listens to touchmove; do the same, and only after the
   * 500ms long-press has activated, so a quick swipe still pans pages.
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
    // The final sample resolves synchronously so the commit and the flight home use the same point.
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
    // Fly back to the origin slot; an aborted drag must not make the ghost vanish mid-screen.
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
   * Release or cancellation: fly the ghost to its destination slot while it fades and settles.
   * Both the position (outer element) and the lift (inner element) are animated with the SAME
   * duration and easing, so scale, opacity and translation stop together — no late snap.
   *
   * Lifecycle is driven by a timer, never by `animation.finish`/`cancel` events. A new pickup can
   * cancel an in-flight settle at any point without recursively unmounting the fresh overlay.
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
      // Reduced motion and a missing overlay must end instantly: no animation and no artificial
      // delay, otherwise the ghost sits frozen on screen for a beat.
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

    // `fill: forwards` keeps the final frame until finishSettlement cancels it, so the ghost never
    // jumps back to the pointer position in the frame before Vue removes it.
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
    // Clean the DOM while the element is still bound, before `draggingId` nullifies the `v-if`.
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
  // Keyboard drag: Space picks up, arrows move the target, Enter drops, Esc cancels.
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

    // No neighbour in this area: the keyboard equivalent of hovering a page edge or the
    // folder's backdrop, so the same commit targets as the pointer path are used.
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
    // Enter on a folder drops into it; Shift+Enter keeps the folder's sort slot.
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
