import { computed, onBeforeUnmount, ref, type Ref } from 'vue'
import type { DesktopItem, DesktopItemType } from '@/types/desktop'
import {
  COLLISION_DISTANCE_COEFFICIENT,
  CollisionEngine,
  DOCK_DROP_ID,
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

type CommitTarget =
  | { kind: 'reorder' | 'into-folder' | 'merge-folder'; targetId: string }
  | { kind: 'to-page'; pageIndex: number }
  | { kind: 'to-dock' | 'folder-out' | 'none' }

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
  let previewFrame: number | null = null
  let dropAnimation: Animation | null = null
  let settlementTimer: ReturnType<typeof setTimeout> | undefined
  let settlementId: string | null = null
  let immediateTargetId: string | null = null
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
      captureItemRects()
      draggingId.value = subject.id
      snapshotForFlip(subject.id)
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

  /** Freeze slot identities for the gesture; FLIP moves the visuals, not the drop semantics. */
  function captureItemRects(): void {
    originalRects.clear()
    options.root.value?.querySelectorAll<HTMLElement>('[data-item-id]').forEach((element) => {
      if (element.dataset.itemId) originalRects.set(element.dataset.itemId, toFlipRect(element.getBoundingClientRect()))
    })
  }

  function snapshotForFlip(excludeId: string): void {
    const entries: Array<[string, Rect]> = []
    options.root.value?.querySelectorAll<HTMLElement>('[data-item-id]').forEach((element) => {
      if (element.dataset.itemId) entries.push([element.dataset.itemId, toFlipRect(element.getBoundingClientRect())])
    })
    flip.snapshot(entries, new Set([excludeId]))
  }

  function resolveTarget(id: string | null, mergeId: string | null): CommitTarget {
    if (!id) return { kind: 'none' }
    if (id === FOLDER_DROP_OUT_ID) return { kind: 'folder-out' }
    if (id === DOCK_DROP_ID) return { kind: 'to-dock' }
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
    previewElement.style.transform = `translate3d(${Math.round(x)}px, ${Math.round(y)}px, 0)`
  }

  function schedulePreviewPosition(x: number, y: number): void {
    latestPreviewPoint = { x: x - grabOffset.x, y: y - grabOffset.y }
    if (!previewElement || previewFrame !== null) return
    previewFrame = requestAnimationFrame(() => {
      previewFrame = null
      applyPreviewPosition(latestPreviewPoint.x, latestPreviewPoint.y)
    })
  }

  /**
   * The preview renders only after activation. Position updates stay imperative after this first
   * paint: making every pointermove reactive re-renders the whole desktop and the overlay lags.
   */
  function bindPreviewElement(element: unknown): void {
    previewElement = element instanceof HTMLElement ? element : null
    if (!previewElement) return
    const activeAnimation = dropAnimation
    dropAnimation = null
    activeAnimation?.cancel()
    previewElement.style.transition = 'none'
    previewElement.style.opacity = '1'
    applyPreviewPosition(latestPreviewPoint.x, latestPreviewPoint.y)
  }

  function emitPreview(subject: DragSubject, targetId: string | null): void {
    if (targetId === previewTargetId) return
    previewTargetId = targetId
    options.onPreview(subject, targetId)
  }

  function setZone(id: string | null): void {
    collision.reset()
    targetArea = null
    immediateTargetId = id
    engine.setCandidate(id, null, false)
    if (engine.activeSubject) {
      emitPreview(engine.activeSubject, null)
    }
  }

  function updateTarget(event: PointerEvent): void {
    const subject = engine.activeSubject
    const root = options.root.value
    if (!subject || !root) return
    schedulePreviewPosition(event.clientX, event.clientY)

    const hit = document.elementFromPoint(event.clientX, event.clientY)
    const pageTarget = hit?.closest<HTMLElement>('[data-page-target]')
    const dock = hit?.closest('[data-dock]')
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

    const area = subject.container === 'folder' ? folder : dock ?? page
    if (!area || !root.contains(area)) {
      setZone(null)
      return
    }
    if (targetArea !== area) {
      collision.reset()
      targetArea = area
    }

    const fallback = dock ? DOCK_DROP_ID : page && subject.container === 'dock'
      ? PAGE_DROP_PREFIX + page.dataset.pageDrop
      : null
    const rect: Rect = {
      left: event.clientX - grabOffset.x,
      top: event.clientY - grabOffset.y,
      width: grabSize.value.width,
      height: grabSize.value.height,
    }
    const targets = [...area.querySelectorAll<HTMLElement>('[data-item-id]')]
      .filter((element) => element.dataset.itemId && element.dataset.itemId !== subject.id)
      .map((element) => ({
        id: element.dataset.itemId!,
        rect: originalRects.get(element.dataset.itemId!) ?? toFlipRect(element.getBoundingClientRect()),
      }))
    const candidates = nearestCandidates(rect, targets)
      .filter((candidate) => candidate.distance <= Math.max(rect.width, rect.height) * COLLISION_DISTANCE_COEFFICIENT)
    const top = collision.resolve(candidates, {
      activeRect: rect,
      draggedType: subject.type,
      lookupType: options.lookupType,
      now: performance.now(),
    })[0]
    immediateTargetId = top?.id ?? fallback
    const covers = overlapRatio(rect, targets.find(({ id }) => top?.id === id)?.rect ?? null)
    const canMerge = !folder && !dock && covers >= FOLDER_OVERLAP_THRESHOLD
      && subject.type !== 'widget' && subject.type !== 'folder' && subject.container === 'page'
      && (top && ['link', 'folder'].includes(options.lookupType(top.id) ?? ''))
    engine.setCandidate(
      top?.id ?? fallback,
      top ? options.lookupType(top.id) : null,
      Boolean(canMerge),
    )
    emitPreview(
      subject,
      canMerge || !page || folder || dock ? null : top?.id ?? null,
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
    engine.begin(
      { id: item.id, type: item.type, container },
      { x: event.clientX, y: event.clientY, time: performance.now() },
      event.pointerType === 'touch' ? 'touch' : event.pointerType === 'pen' ? 'pen' : 'mouse',
    )
    window.addEventListener('pointermove', handleMove, { passive: false })
    window.addEventListener('pointerup', handleUp)
    window.addEventListener('pointercancel', handleCancel)
    window.addEventListener('keydown', handleKeydown, true)
    window.addEventListener('blur', handleBlur)
  }

  function handleMove(event: PointerEvent): void {
    if (event.pointerId !== pointerId) return
    if (!engine.move({ x: event.clientX, y: event.clientY, time: performance.now() })) return
    event.preventDefault()
    updateTarget(event)
  }

  function endPointer(): void {
    pointerId = null
    window.removeEventListener('pointermove', handleMove)
    window.removeEventListener('pointerup', handleUp)
    window.removeEventListener('pointercancel', handleCancel)
    window.removeEventListener('keydown', handleKeydown, true)
    window.removeEventListener('blur', handleBlur)
    if (suppressClick) releaseTimer = setTimeout(() => { suppressClick = false }, 0)
  }

  function handleUp(event: PointerEvent): void {
    if (event.pointerId !== pointerId) return
    if (engine.isDragging) updateTarget(event)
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
    suppressClick ||= engine.isDragging
    engine.cancel(reason)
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
    if (acceptedId && !acceptedId.startsWith(PAGE_DROP_PREFIX) && acceptedId !== DOCK_DROP_ID) {
      const target = root.querySelector<HTMLElement>(`[data-item-id="${CSS.escape(acceptedId)}"]`)
      if (target) return target.getBoundingClientRect()
    }
    return root.querySelector<HTMLElement>(`[data-item-id="${CSS.escape(subjectId)}"]`)?.getBoundingClientRect() ?? null
  }

  function beginSettlement(rect: DOMRect | null): void {
    if (settlementId === null) return
    if (!previewElement || !rect || prefersReducedMotion()) {
      finishSettlement()
      return
    }

    if (previewFrame !== null) {
      cancelAnimationFrame(previewFrame)
      previewFrame = null
    }
    applyPreviewPosition(latestPreviewPoint.x, latestPreviewPoint.y)
    settling.value = true
    const from = previewElement.style.transform
    const to = `translate3d(${Math.round(rect.left)}px, ${Math.round(rect.top)}px, 0)`

    if (typeof previewElement.animate !== 'function') {
      previewElement.style.transition = 'transform 180ms cubic-bezier(0.18, 0.67, 0.6, 1), opacity 180ms ease-out'
      previewElement.style.transform = to
      previewElement.style.opacity = '0'
      settlementTimer = setTimeout(finishSettlement, 180)
      return
    }

    dropAnimation = previewElement.animate(
      [
        { transform: from, opacity: 1 },
        { transform: to, opacity: 0 },
      ],
      {
        duration: 220,
        easing: 'cubic-bezier(0.18, 0.67, 0.6, 1)',
        fill: 'forwards',
      },
    )
    dropAnimation.addEventListener('finish', finishSettlement, { once: true })
    dropAnimation.addEventListener('cancel', finishSettlement, { once: true })
  }

  function finishSettlement(): void {
    const activeAnimation = dropAnimation
    dropAnimation = null
    activeAnimation?.cancel()
    if (settlementTimer !== undefined) {
      clearTimeout(settlementTimer)
      settlementTimer = undefined
    }
    settlementId = null
    settling.value = false
    draggingId.value = null
    if (previewElement) {
      previewElement.style.opacity = '0'
      previewElement.style.removeProperty('transform')
      previewElement.style.removeProperty('transition')
    }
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
    const area = current.closest<HTMLElement>('[data-page-drop], [data-dock], [data-folder-panel]') ?? root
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
    if (pageArea || subject?.container === 'dock') {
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
    if (previewFrame !== null) cancelAnimationFrame(previewFrame)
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
