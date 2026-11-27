import { computed, onBeforeUnmount, ref, type Ref } from 'vue'
import type { DesktopItem, DesktopItemType } from '@/types/desktop'
import {
  COLLISION_DISTANCE_COEFFICIENT,
  CollisionEngine,
  FOLDER_DROP_OUT_ID,
  PAGE_DROP_PREFIX,
  nearestCandidates,
  overlapRatio,
  type Rect,
} from '../engine/collisionEngine'
import { DragEngine, type DragPhase, type DragSubject } from '../engine/dragEngine'
import { FlipManager, toFlipRect } from '../engine/flipAnimation'

/**
 * Wires the three engines to the DOM.
 *
 * Division of responsibility, which is the point of the split:
 *   • `DragEngine` decides *whether* a gesture is a drag (8px / 500ms thresholds) and owns the
 *     transaction lifecycle.
 *   • `CollisionEngine` decides *what* is under the pointer (distance gate, debounce, special zones).
 *   • `FlipManager` animates the reflow after the store commits.
 *
 * This composable only does DOM plumbing: rect collection, pointer listeners, and click
 * suppression. It never mutates the layout — the shell's `onCommit` does that exactly once.
 */

export type CommitTargetKind = 'reorder' | 'into-folder' | 'merge-folder' | 'to-page' | 'folder-out' | 'none'

export interface CommitTarget {
  kind: CommitTargetKind
  targetId: string | null
  pageIndex?: number
}

export interface UseDesktopDragOptions {
  /** Desktop root; all candidate rects are collected inside it. */
  root: Ref<HTMLElement | null>
  lookupType: (id: string) => DesktopItemType | null
  lookupItem: (id: string) => DesktopItem | null
  onCommit: (subject: DragSubject, target: CommitTarget) => void
  onCancel?: (reason: string) => void
  /**
   * True while a folder overlay is open, so the drop-out zone is available and drops outside the
   * folder mean "move out" rather than "reorder on the page".
   */
  isFolderOpen?: () => boolean
}

export function useDesktopDrag(options: UseDesktopDragOptions) {
  const engine = new DragEngine({
    onPhaseChange: (phase) => {
      phaseRef.value = phase
      if (phase === 'idle') {
        draggingId.value = null
        targetId.value = null
        mergeTargetId.value = null
      }
    },
    onStart: (subject) => {
      draggingId.value = subject.id
      // Snapshot every non-dragged tile *before* anything moves, so FLIP has a valid First state.
      snapshotForFlip(subject.id)
    },
    onTargetChange: (id) => {
      targetId.value = id
    },
    onMergeArm: (folderId) => {
      mergeTargetId.value = folderId
    },
    onCommit: (id) => {
      const subject = engine.activeSubject
      if (!subject) return
      const resolved = resolveTarget(subject, id, mergeTargetId.value)
      justDragged = true
      options.onCommit(subject, resolved)
    },
    onCancel: (reason) => {
      // A cancelled drag must not leave half-applied FLIP transforms behind.
      flip.clear()
      options.onCancel?.(reason)
    },
  })

  const collision = new CollisionEngine()
  const flip = new FlipManager()

  const phaseRef = ref<DragPhase>('idle')
  const draggingId = ref<string | null>(null)
  const targetId = ref<string | null>(null)
  const mergeTargetId = ref<string | null>(null)

  /** Pointer position in viewport coordinates, for the drag preview. */
  const pointer = ref({ x: 0, y: 0 })
  /** Offset of the grab point inside the tile, so the preview does not jump on activation. */
  const grabOffset = ref({ x: 0, y: 0 })
  const grabSize = ref({ width: 0, height: 0 })
  const activeRect = ref<Rect | null>(null)

  /** Set on commit so the following `click` is swallowed instead of opening the item. */
  let justDragged = false

  const draggingItem = computed(() => (draggingId.value ? options.lookupItem(draggingId.value) : null))
  const isDragging = computed(() => phaseRef.value === 'dragging' || phaseRef.value === 'targeting')

  const previewStyle = computed(() => ({
    left: `${pointer.value.x - grabOffset.value.x}px`,
    top: `${pointer.value.y - grabOffset.value.y}px`,
    width: `${grabSize.value.width}px`,
    height: `${grabSize.value.height}px`,
  }))

  function snapshotForFlip(excludeId: string): void {
    const root = options.root.value
    if (!root) return

    const entries: Array<[string, ReturnType<typeof toFlipRect>]> = []
    root.querySelectorAll<HTMLElement>('[data-item-id]').forEach((element) => {
      const id = element.dataset.itemId
      if (!id) return
      entries.push([id, toFlipRect(element.getBoundingClientRect())])
    })

    flip.snapshot(entries, new Set([excludeId]))
  }

  /** Measures every droppable inside the desktop and resolves the nearest ones. */
  function collectCandidates(): Array<{ id: string; rect: Rect }> {
    const root = options.root.value
    if (!root) return []

    const targets: Array<{ id: string; rect: Rect }> = []

    root.querySelectorAll<HTMLElement>('[data-item-id]').forEach((element) => {
      const id = element.dataset.itemId
      if (!id || id === draggingId.value) return
      targets.push({ id, rect: toFlipRect(element.getBoundingClientRect()) })
    })

    root.querySelectorAll<HTMLElement>('[data-page-drop]').forEach((element) => {
      const index = element.dataset.pageDrop
      if (index === undefined) return
      targets.push({ id: `${PAGE_DROP_PREFIX}${index}`, rect: toFlipRect(element.getBoundingClientRect()) })
    })

    // Only present while a folder overlay is open.
    const dropOut = root.querySelector<HTMLElement>('[data-folder-dropout]')
    if (dropOut) {
      targets.push({ id: FOLDER_DROP_OUT_ID, rect: toFlipRect(dropOut.getBoundingClientRect()) })
    }

    return targets
  }

  function resolveTarget(subject: DragSubject, rawId: string | null, mergeId: string | null): CommitTarget {
    if (!rawId) return { kind: 'none', targetId: null }

    if (rawId.startsWith(PAGE_DROP_PREFIX)) {
      const pageIndex = Number.parseInt(rawId.slice(PAGE_DROP_PREFIX.length), 10)
      return { kind: 'to-page', targetId: rawId, pageIndex: Number.isFinite(pageIndex) ? pageIndex : 0 }
    }

    if (rawId === FOLDER_DROP_OUT_ID) {
      return { kind: 'folder-out', targetId: rawId }
    }

    const targetType = options.lookupType(rawId)

    if (mergeId === rawId) {
      if (targetType === 'folder') return { kind: 'into-folder', targetId: rawId }
      if (targetType === 'link') return { kind: 'merge-folder', targetId: rawId }
    }

    // Dropping onto a folder without the long hover is a reorder, exactly as in the original.
    void subject
    return { kind: 'reorder', targetId: rawId }
  }

  function onPointerDown(event: PointerEvent, item: DesktopItem, container: 'page' | 'dock'): void {
    if (event.button !== 0) return
    if (phaseRef.value !== 'idle') return

    // Resolve the actual tile rather than `currentTarget`: pointerdown often lands on a wrapper or
    // a child <img>, and using the wrapper's rect would offset the preview by the label height.
    const target = event.target as HTMLElement | null
    const element = target?.closest<HTMLElement>('[data-item-id]') ?? (event.currentTarget as HTMLElement | null)
    const rect = element?.getBoundingClientRect()

    pointer.value = { x: event.clientX, y: event.clientY }
    grabSize.value = rect ? { width: rect.width, height: rect.height } : { width: 60, height: 60 }
    grabOffset.value = rect
      ? { x: event.clientX - rect.left, y: event.clientY - rect.top }
      : { x: 30, y: 30 }
    activeRect.value = rect ? toFlipRect(rect) : null

    collision.reset()
    engine.begin(
      { id: item.id, type: item.type, container },
      { x: event.clientX, y: event.clientY, time: performance.now() },
      event.pointerType === 'touch' ? 'touch' : event.pointerType === 'pen' ? 'pen' : 'mouse',
    )

    attachWindowListeners()
  }

  function handleMove(event: PointerEvent): void {
    const dragged = engine.move({ x: event.clientX, y: event.clientY, time: performance.now() })
    if (!dragged) return

    event.preventDefault()

    pointer.value = { x: event.clientX, y: event.clientY }

    // The preview rect is the grab size following the pointer; collisions are measured against it
    // rather than the element's original rect, which is what makes the 1.5× distance gate behave.
    const rect: Rect = {
      left: pointer.value.x - grabOffset.value.x,
      top: pointer.value.y - grabOffset.value.y,
      width: grabSize.value.width,
      height: grabSize.value.height,
    }
    activeRect.value = rect

    const candidates = nearestCandidates(rect, collectCandidates())
    const resolved = collision.resolve(candidates, {
      activeRect: rect,
      draggedType: engine.activeSubject?.type ?? null,
      lookupType: options.lookupType,
      now: performance.now(),
    })

    const top = resolved[0]
    engine.setCandidate(top ? top.id : null, top ? options.lookupType(top.id) : null)
  }

  function handleUp(): void {
    detachWindowListeners()
    const wasDragging = isDragging.value
    engine.end()
    if (wasDragging) {
      // Let the click event fire first, then clear the suppression flag.
      setTimeout(() => {
        justDragged = false
      }, 0)
    } else {
      justDragged = false
    }
  }

  function handleCancelEvent(): void {
    detachWindowListeners()
    engine.cancel('pointer-cancel')
  }

  function handleKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape' && phaseRef.value !== 'idle') {
      detachWindowListeners()
      engine.cancel('escape')
      justDragged = true
      setTimeout(() => {
        justDragged = false
      }, 0)
    }
  }

  let attached = false

  function attachWindowListeners(): void {
    if (attached) return
    attached = true
    window.addEventListener('pointermove', handleMove, { passive: false })
    window.addEventListener('pointerup', handleUp)
    window.addEventListener('pointercancel', handleCancelEvent)
    window.addEventListener('keydown', handleKeydown)
    window.addEventListener('blur', handleCancelEvent)
  }

  function detachWindowListeners(): void {
    if (!attached) return
    attached = false
    window.removeEventListener('pointermove', handleMove)
    window.removeEventListener('pointerup', handleUp)
    window.removeEventListener('pointercancel', handleCancelEvent)
    window.removeEventListener('keydown', handleKeydown)
    window.removeEventListener('blur', handleCancelEvent)
  }

  /** Plays FLIP after the store has re-rendered. Call from the commit handler via `nextTick`. */
  function playFlip(): void {
    flip.play((id) => options.root.value?.querySelector<HTMLElement>(`[data-item-id="${CSS.escape(id)}"]`) ?? null)
  }

  /** True when a click should be ignored because it is the tail of a drag. */
  function consumeClickSuppression(): boolean {
    if (!justDragged) return false
    justDragged = false
    return true
  }

  /** Folder-merge detection for the open-folder overlay, using area overlap rather than distance. */
  function folderOverlap(targetRect: Rect | null): number {
    return activeRect.value ? overlapRatio(activeRect.value, targetRect) : 0
  }

  onBeforeUnmount(() => {
    detachWindowListeners()
    engine.cancel('unmount')
    flip.clear()
  })

  return {
    // state
    phase: phaseRef,
    isDragging,
    draggingId,
    draggingItem,
    targetId,
    mergeTargetId,
    previewStyle,
    activeRect,
    // handlers
    onPointerDown,
    playFlip,
    consumeClickSuppression,
    folderOverlap,
    // tuning constants surfaced for tests and for the docs
    collisionDistanceCoefficient: COLLISION_DISTANCE_COEFFICIENT,
  }
}
