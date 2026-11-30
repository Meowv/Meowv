import type { DesktopItemType } from '@/types/desktop'

/**
 * Pointer-driven drag transaction.
 *
 * Why not HTML5 drag-and-drop: the original used @dnd-kit with Pointer Events precisely because
 * HTML5 DnD cannot express "activate after 8px", "activate after a 500ms long press", custom drop
 * zones, or a drag preview that survives re-render. The task brief forbids regressing to an HTML5
 * list, so this engine reproduces the pointer contract.
 *
 * Thresholds are the original's, extracted from `Desktop.tsx:1008-1014` and `:1153-1215`:
 *   • mouse: activate after 8px of travel (`activationConstraint: { distance: 8 }`)
 *   • touch: activate after 500ms hold with ≤10px drift (`{ delay: 500, tolerance: 10 }`)
 *   • folder merge: the dragged item must cover ≥50% of the folder for 500ms
 *   • a tap that never reaches the threshold stays a click
 *
 * The engine is DOM-free: the caller feeds pointer samples and rects, and receives callbacks. That
 * makes every rule above unit-testable with a fake clock, which is the only way to test debounce
 * logic honestly.
 */

export const MOUSE_ACTIVATION_DISTANCE = 8
export const TOUCH_ACTIVATION_DELAY_MS = 500
export const TOUCH_ACTIVATION_TOLERANCE = 10
export const FOLDER_MERGE_HOVER_MS = 500

export type PointerKind = 'mouse' | 'touch' | 'pen'

export type DragPhase =
  /** Nothing pressed. */
  | 'idle'
  /** Pointer is down but the activation threshold has not been reached. */
  | 'armed'
  /** Activated; the preview follows the pointer. */
  | 'dragging'
  /** A valid drop target is accepted. */
  | 'targeting'

interface PointerSample {
  x: number
  y: number
  /** Milliseconds since the drag began; injected so tests control time. */
  time: number
}

export interface DragSubject {
  id: string
  type: DesktopItemType
  /** Where the item started. Dock items cannot be merged into folders. */
  container: 'page' | 'dock' | 'folder'
}

interface DragTimers {
  setTimeout: (handler: () => void, ms: number) => number
  clearTimeout: (handle: number) => void
}

interface DragCallbacks {
  /** Threshold crossed; render the preview. */
  onStart?: (subject: DragSubject) => void
  /** Phase changed, for cursor/aria state. */
  onPhaseChange?: (phase: DragPhase) => void
  /** Accepted drop target changed (icon id, page drop zone, folder drop-out, or null). */
  onTargetChange?: (targetId: string | null) => void
  /** Folder-long-hover armed; drop should merge/insert instead of reorder. */
  onMergeArm?: (folderId: string | null) => void
  /** Pointer released over a target. */
  onCommit?: (targetId: string | null) => void
  /** Aborted: Escape, pointercancel, unmount, or a lost pointer capture. */
  onCancel?: (reason: DragCancelReason) => void
}

export type DragCancelReason =
  | 'escape'
  | 'pointer-cancel'
  | 'unmount'
  | 'blur'
  | 'context-menu'

const defaultTimers: DragTimers = {
  setTimeout: (handler, ms) => globalThis.setTimeout(handler, ms) as unknown as number,
  clearTimeout: (handle) => globalThis.clearTimeout(handle),
}

export class DragEngine {
  private phase: DragPhase = 'idle'
  private subject: DragSubject | null = null
  private origin: PointerSample | null = null
  private candidateId: string | null = null
  private acceptedId: string | null = null
  private mergeTargetId: string | null = null

  private activationTimer: number | null = null
  private mergeTimer: number | null = null
  /** Folder whose hover countdown is running. Distinct from `mergeTargetId` (already armed). */
  private mergePendingId: string | null = null

  constructor(
    private readonly callbacks: DragCallbacks = {},
    private readonly timers: DragTimers = defaultTimers,
  ) {}

  get currentPhase(): DragPhase {
    return this.phase
  }

  get activeSubject(): DragSubject | null {
    return this.subject
  }

  /** Id of the accepted drop target, or null. */
  get target(): string | null {
    return this.acceptedId
  }

  /** Folder armed by long hover, or null. */
  get mergeTarget(): string | null {
    return this.mergeTargetId
  }

  /** True once the pointer has travelled far enough that the gesture is a drag, not a click. */
  get isDragging(): boolean {
    return this.phase === 'dragging' || this.phase === 'targeting'
  }

  /**
   * Pointer went down on a draggable item.
   *
   * Mouse activates on distance; touch/pen activate on a hold timer. Starting a second gesture
   * while one is active is ignored rather than silently swallowing the first, so a stray second
   * finger cannot orphan a drag.
   */
  begin(subject: DragSubject, sample: PointerSample, kind: PointerKind): void {
    if (this.phase !== 'idle') return

    this.subject = subject
    this.origin = sample
    this.candidateId = null
    this.acceptedId = null
    this.mergeTargetId = null
    this.setPhase('armed')

    if (kind === 'touch' || kind === 'pen') {
      this.activationTimer = this.timers.setTimeout(() => {
        this.activationTimer = null
        // The tolerance is enforced in `move`; reaching here means the finger stayed put.
        this.activate()
      }, TOUCH_ACTIVATION_DELAY_MS)
    }
  }

  /**
   * Keyboard pickup: activate immediately at the focused item, with that slot as the initial target.
   * Pointer-only thresholds do not apply; the arrow keys move `candidateId` instead.
   */
  beginKeyboard(subject: DragSubject): void {
    if (this.phase !== 'idle') return

    this.subject = subject
    this.origin = null
    this.candidateId = subject.id
    this.acceptedId = subject.id
    this.mergeTargetId = null
    this.setPhase('armed')
    this.activate()
    this.setPhase('targeting')
    this.callbacks.onTargetChange?.(subject.id)
  }

  /** Pointer moved. Returns true when the engine consumed the event as a drag. */
  move(sample: PointerSample): boolean {
    if (this.phase === 'idle' || !this.subject || !this.origin) return false


    if (this.phase === 'armed') {
      const dx = sample.x - this.origin.x
      const dy = sample.y - this.origin.y
      const distance = Math.hypot(dx, dy)

      if (this.activationTimer !== null) {
        // Touch: leaving the tolerance circle cancels the pending long press so the gesture can
        // become a scroll instead of a drag.
        if (distance > TOUCH_ACTIVATION_TOLERANCE) {
          this.clearActivationTimer()
          this.reset()
        }
        return false
      }

      if (distance < MOUSE_ACTIVATION_DISTANCE) return false
      this.activate()
    }

    return this.isDragging
  }

  /** Pointer released. Commits when a target is accepted, otherwise cancels. */
  end(): void {
    if (this.phase === 'idle') return

    this.clearActivationTimer()
    try {
      if (this.isDragging) this.callbacks.onCommit?.(this.acceptedId)
    } finally {
      this.clearMergeTimer()
      this.reset()
    }
  }

  /** Aborts the gesture and reports why. */
  cancel(reason: DragCancelReason): void {
    if (this.phase === 'idle') return

    const wasDragging = this.isDragging
    this.clearActivationTimer()
    this.clearMergeTimer()
    this.reset()

    if (wasDragging) {
      this.callbacks.onCancel?.(reason)
    }
  }

  /**
   * Reports the currently resolved drop target (from the collision engine).
   *
   * Arming a folder merge is separate from accepting a target: the target decides *order*, the
   * merge arm decides *containment*, and conflating them is what made the original drop an icon
   * into a folder on a fast pass-through.
   */
  setCandidate(targetId: string | null, targetType: DesktopItemType | null, overlapAllowsMerge = true): void {
    if (!this.isDragging) return

    const normalised = targetId ?? null
    const changed = normalised !== this.candidateId
    this.candidateId = normalised

    // Only folders and links can be merge targets: a folder is "drop into", a link is "create a
    // new folder with both". Widgets and folders being dragged never merge (matches the original).
    const dragType = this.subject?.type
    const mergeEligible =
      normalised !== null &&
      (targetType === 'folder' || targetType === 'link') &&
      dragType !== null &&
      dragType !== 'widget' &&
      dragType !== 'folder'
    const mergeEligibleFromPage = this.subject?.container === 'page'
    const canArmMerge = mergeEligible && mergeEligibleFromPage && overlapAllowsMerge

    if (canArmMerge) {
      if (this.mergeTargetId !== normalised) this.startMergeTimer(normalised)
    } else {
      this.clearMergeTimer()
    }

    if (changed) {
      this.acceptedId = normalised
      this.setPhase(normalised === null ? 'dragging' : 'targeting')
      this.callbacks.onTargetChange?.(normalised)
    }
  }

  /** Re-arms the folder hover timer when the pointer leaves and re-enters the same folder. */
  clearMergeArm(): void {
    this.clearMergeTimer()
  }

  private activate(): void {
    if (!this.subject) return
    this.setPhase('dragging')
    this.callbacks.onStart?.(this.subject)
  }

  private startMergeTimer(folderId: string): void {
    // Guard against restarting an in-flight countdown. A pointermove fires dozens of times a
    // second, and every one of them re-reports the same candidate; without this guard each report
    // would reset the timer and a folder could never be armed. (Found by the e2e hover test.)
    if (this.mergePendingId === folderId || this.mergeTargetId === folderId) return

    this.clearMergeTimer()
    this.mergePendingId = folderId
    this.mergeTimer = this.timers.setTimeout(() => {
      this.mergeTimer = null
      this.mergeTargetId = folderId
      this.callbacks.onMergeArm?.(folderId)
    }, FOLDER_MERGE_HOVER_MS)
  }

  private clearMergeTimer(): void {
    if (this.mergeTimer !== null) {
      this.timers.clearTimeout(this.mergeTimer)
      this.mergeTimer = null
    }
    this.mergePendingId = null
    if (this.mergeTargetId !== null) {
      this.mergeTargetId = null
      this.callbacks.onMergeArm?.(null)
    }
  }

  private clearActivationTimer(): void {
    if (this.activationTimer !== null) {
      this.timers.clearTimeout(this.activationTimer)
      this.activationTimer = null
    }
  }

  private setPhase(phase: DragPhase): void {
    if (this.phase === phase) return
    this.phase = phase
    this.callbacks.onPhaseChange?.(phase)
  }

  private reset(): void {
    this.subject = null
    this.origin = null
    this.candidateId = null
    this.acceptedId = null
    this.setPhase('idle')
  }
}
