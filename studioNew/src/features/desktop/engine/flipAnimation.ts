/**
 * FLIP animation for grid reordering.
 *
 * First → Last → Invert → Play. The point is that a reorder must look like the icons slid, not
 * like they teleported; the original achieved this with a `FlipManager` helper around dnd-kit.
 *
 * Two subtleties this implementation has to get right:
 *
 *   1. **Never stack with the drag transform.** The dragged element is already offset by the drag
 *      preview. Animating its transform too makes it fly away from the cursor. Callers exclude the
 *      dragged id from the snapshot, and `play()` also refuses to animate an element that carries
 *      the `data-dragging` attribute.
 *   2. **Interruptibility.** A second drag can start while the first animation is still running.
 *      Stale animations are cancelled before the new ones begin, otherwise transforms accumulate.
 */

export interface FlipRect {
  left: number
  top: number
  width: number
  height: number
}

interface FlipDelta {
  x: number
  y: number
  /** Ratio of new to old size; 1 when unchanged. */
  scaleX: number
  scaleY: number
}

/** Pure inverse-transform math. Separated so it can be tested without a DOM. */
export function computeFlipDelta(first: FlipRect, last: FlipRect): FlipDelta {
  const scaleX = first.width > 0 && last.width > 0 ? last.width / first.width : 1
  const scaleY = first.height > 0 && last.height > 0 ? last.height / first.height : 1

  return {
    // Translate by the delta of the top-left corners, then undo any scale around the centre so
    // the visual size change does not shift the item sideways.
    x: first.left - last.left,
    y: first.top - last.top,
    scaleX,
    scaleY,
  }
}

/** True when the movement is too small to be worth animating. */
export function isNegligible(delta: FlipDelta, thresholdPx = 0.5): boolean {
  return (
    Math.abs(delta.x) < thresholdPx &&
    Math.abs(delta.y) < thresholdPx &&
    Math.abs(delta.scaleX - 1) < 0.01 &&
    Math.abs(delta.scaleY - 1) < 0.01
  )
}

interface FlipOptions {
  durationMs?: number
  /** Matches the original `transform 250ms cubic-bezier(.25,1,.5,1)`. */
  easing?: string
  /** Honours `prefers-reduced-motion`. */
  reducedMotion?: () => boolean
}

const DEFAULT_DURATION = 250
const DEFAULT_EASING = 'cubic-bezier(0.25, 1, 0.5, 1)'

export class FlipManager {
  private first = new Map<string, FlipRect>()
  private animations = new Map<string, Animation>()

  private readonly duration: number
  private readonly easing: string
  private readonly reducedMotion: () => boolean

  constructor(options: FlipOptions = {}) {
    this.duration = options.durationMs ?? DEFAULT_DURATION
    this.easing = options.easing ?? DEFAULT_EASING
    this.reducedMotion =
      options.reducedMotion ??
      (() => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches)
  }

  get hasSnapshot(): boolean {
    return this.first.size > 0
  }

  /**
   * Records the current geometry. Call **before** mutating the layout.
   *
   * `exclude` should contain the dragged item's id: its rect is offset by the drag preview, so it
   * is not a valid "First" state.
   */
  snapshot(entries: Iterable<readonly [string, FlipRect]>, exclude?: ReadonlySet<string>): void {
    // A previous reorder may still be animating. Measuring that interpolated transform as "First"
    // makes the next FLIP jump; cancel first so every rect is the element's true grid position.
    this.cancelRunning()
    this.first.clear()
    for (const [key, rect] of entries) {
      if (exclude?.has(key)) continue
      this.first.set(key, rect)
    }
  }

  /** Drops the snapshot without animating (used when a drag is cancelled). */
  clear(): void {
    this.first.clear()
    this.cancelRunning()
  }

  /** Cancels in-flight animations; called before starting new ones. */
  cancelRunning(): void {
    for (const animation of this.animations.values()) {
      animation.cancel()
    }
    this.animations.clear()
  }

  /**
   * Measures the new geometry and plays the inverse transform.
   *
   * @param resolve maps an item id to its element after the re-render.
   * @returns how many elements were animated.
   */
  play(resolve: (key: string) => HTMLElement | null): number {
    const snapshot = this.first
    this.first = new Map()

    if (snapshot.size === 0) return 0
    if (this.reducedMotion()) return 0

    this.cancelRunning()

    let animated = 0

    for (const [key, before] of snapshot) {
      const element = resolve(key)
      if (!element) continue
      // Check per element rather than on `Element.prototype`: the Web Animations API is absent in
      // jsdom and in some embedded webviews, and feature-detecting the object we are about to use is
      // both safer and testable.
      if (typeof element.animate !== 'function') continue
      // The dragged element is transformed by the drag layer; animating it would double-move it.
      if (element.hasAttribute('data-dragging')) continue

      const box = element.getBoundingClientRect()
      const after: FlipRect = { left: box.left, top: box.top, width: box.width, height: box.height }
      const delta = computeFlipDelta(before, after)
      if (isNegligible(delta)) continue

      const from = `translate3d(${delta.x}px, ${delta.y}px, 0) scale(${delta.scaleX}, ${delta.scaleY})`
      const animation = element.animate(
        [{ transform: from }, { transform: 'translate3d(0, 0, 0) scale(1, 1)' }],
        {
          duration: this.duration,
          easing: this.easing,
          composite: 'replace',
          fill: 'none',
        },
      )

      this.animations.set(key, animation)
      animation.addEventListener('finish', () => this.animations.delete(key), { once: true })
      animation.addEventListener('cancel', () => this.animations.delete(key), { once: true })
      animated += 1
    }

    return animated
  }
}

/** Reads a DOMRect into the plain shape used above. */
export function toFlipRect(rect: DOMRect): FlipRect {
  return { left: rect.left, top: rect.top, width: rect.width, height: rect.height }
}
