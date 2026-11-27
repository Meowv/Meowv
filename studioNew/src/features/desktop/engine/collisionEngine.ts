import type { DesktopItemType } from '@/types/desktop'

/**
 * Collision resolution for desktop drag.
 *
 * Ported from `createFolderAwareCollision()` in `Desktop.tsx` (lines 719–860). The original used
 * dnd-kit's `closestCenter` and then filtered/debounced its output; this version takes the raw
 * candidates and applies the same two protections, so the behaviour is unchanged while the code
 * becomes a testable class instead of module-level mutable globals.
 *
 * Why the debounce exists at all: without it, the moment a dragged icon's centre is nearer a
 * neighbour than its own slot the order swaps, so the user can never hover over a folder long
 * enough to drop *into* it.
 */

/** Folder/link targets need a longer settle time so a merge-hover is possible. */
export const SORT_DEBOUNCE_FOLDER_MS = 300

/** Regular icon targets only need to stop grid jitter on fast pointer moves. */
export const SORT_DEBOUNCE_ICON_MS = 60

/** Distance gate as a multiple of the dragged item's larger dimension. */
export const COLLISION_DISTANCE_COEFFICIENT = 1.5

export const PAGE_DROP_PREFIX = '__page-drop-'
export const FOLDER_DROP_OUT_ID = '__folder-drop-out'
export const DOCK_DROP_ID = '__dock-drop'

/**
 * Screen-space rectangle.
 *
 * Deliberately the same shape as `FlipRect` (left/top/width/height) instead of `DOMRect`: the two
 * are interchangeable, so rects can move between the drag and FLIP layers without conversion, and
 * tests can build one by hand.
 */
export interface Rect {
  left: number
  top: number
  width: number
  height: number
}

/** One candidate returned by the centre-distance search. */
export interface CollisionCandidate {
  id: string
  /** Centre distance in CSS pixels. */
  distance: number
}

export interface ResolveContext {
  /** Live rect of the dragged element. */
  activeRect: Rect | null
  /** Type of the item being dragged. */
  draggedType: DesktopItemType | null
  /** Looks up the type of a candidate id, or null when unknown (e.g. a drop zone). */
  lookupType: (id: string) => DesktopItemType | null
  /** Injected clock so debounce is deterministic in tests. */
  now: number
}

/** True for the non-icon drop zones that must always stay reachable. */
export function isSpecialZone(id: string): boolean {
  return id.startsWith(PAGE_DROP_PREFIX) || id === FOLDER_DROP_OUT_ID || id === DOCK_DROP_ID
}

/** Area-overlap ratio of the smaller rect. Used for folder-merge detection. */
export function overlapRatio(a: Rect | null, b: Rect | null): number {
  if (!a || !b) return 0

  const left = Math.max(a.left, b.left)
  const right = Math.min(a.left + a.width, b.left + b.width)
  const top = Math.max(a.top, b.top)
  const bottom = Math.min(a.top + a.height, b.top + b.height)

  if (left >= right || top >= bottom) return 0

  const overlapArea = (right - left) * (bottom - top)
  const smallerArea = Math.min(a.width * a.height, b.width * b.height)
  return smallerArea > 0 ? overlapArea / smallerArea : 0
}

/** A dragged icon must cover at least this fraction of a folder to arm a merge. */
export const FOLDER_OVERLAP_THRESHOLD = 0.5

export class CollisionEngine {
  private stableId: string | null = null
  private pendingId: string | null = null
  private pendingSince = 0

  /** Clears all debounce state. Called on drag start, drag end and cancel. */
  reset(): void {
    this.stableId = null
    this.pendingId = null
    this.pendingSince = 0
  }

  /** Currently accepted target, for tests and for restoring after an interruption. */
  get stableTarget(): string | null {
    return this.stableId
  }

  /**
   * Filters and debounces the raw candidates.
   *
   * Order of operations, matching the original:
   *   1. Split out special zones (page drop targets, folder drop-out) — these bypass both the
   *      distance gate and the debounce.
   *   2. Drop candidates farther than `1.5 × max(width, height)` of the dragged element.
   *   3. If nothing is close, keep reporting the previous stable target (prevents jitter).
   *   4. If the nearest candidate changed, start a debounce timer sized by the target type and
   *      keep reporting the previous stable target meanwhile.
   */
  resolve(candidates: CollisionCandidate[], context: ResolveContext): CollisionCandidate[] {
    if (candidates.length === 0) {
      this.reset()
      return []
    }

    const special = candidates.filter((candidate) => isSpecialZone(candidate.id))
    const withSpecial = (result: CollisionCandidate[]): CollisionCandidate[] => {
      if (special.length === 0) return result
      const normal = result.filter((candidate) => !isSpecialZone(candidate.id))
      // Special zones are only a fallback: a real icon always wins.
      return normal.length === 0 ? special : [...normal, ...special]
    }

    const activeRect = context.activeRect
    if (!activeRect) return candidates

    const iconSize = Math.max(activeRect.width, activeRect.height)
    const threshold = iconSize * COLLISION_DISTANCE_COEFFICIENT

    const close = candidates.filter((candidate) => {
      if (isSpecialZone(candidate.id)) return false
      return candidate.distance <= threshold
    })

    if (close.length === 0) {
      if (special.length > 0) return special
      if (this.stableId !== null) {
        const kept = candidates.find((candidate) => candidate.id === this.stableId)
        return withSpecial(kept ? [kept] : [])
      }
      return withSpecial([])
    }

    const top = close[0]!

    if (top.id === this.stableId) {
      this.pendingId = null
      return withSpecial(close)
    }

    if (top.id !== this.pendingId) {
      this.pendingId = top.id
      this.pendingSince = context.now
      if (this.stableId !== null) {
        const kept = candidates.find((candidate) => candidate.id === this.stableId)
        return withSpecial(kept ? [kept] : close)
      }
      return withSpecial(close)
    }

    // Folders and widgets being dragged always use the fast debounce: they never merge, so there
    // is no reason to make their reordering feel sticky.
    const draggingFolder = context.draggedType === 'folder'
    const draggingWidget = context.draggedType === 'widget'
    const targetType = context.lookupType(top.id)
    const targetIsFolderOrLink = !draggingFolder && !draggingWidget && (targetType === 'folder' || targetType === 'link')
    const debounceMs = targetIsFolderOrLink ? SORT_DEBOUNCE_FOLDER_MS : SORT_DEBOUNCE_ICON_MS

    if (context.now - this.pendingSince >= debounceMs) {
      this.stableId = top.id
      this.pendingId = null
      return withSpecial(close)
    }

    if (this.stableId !== null) {
      const kept = candidates.find((candidate) => candidate.id === this.stableId)
      return withSpecial(kept ? [kept] : close)
    }
    return withSpecial(close)
  }
}

/** Centre distance between two rects. Exposed for the drag layer, which does the searching. */
export function centreDistance(a: Rect, b: Rect): number {
  const ax = a.left + a.width / 2
  const ay = a.top + a.height / 2
  const bx = b.left + b.width / 2
  const by = b.top + b.height / 2
  return Math.hypot(ax - bx, ay - by)
}

/** Finds the nearest `limit` candidates, closest first. */
export function nearestCandidates(
  activeRect: Rect,
  targets: ReadonlyArray<{ id: string; rect: Rect }>,
  limit = 8,
): CollisionCandidate[] {
  return targets
    .map((target) => ({ id: target.id, distance: centreDistance(activeRect, target.rect) }))
    .sort((a, b) => a.distance - b.distance)
    .slice(0, limit)
}
