import { describe, expect, it, vi } from 'vitest'
import {
  DragEngine,
  FOLDER_MERGE_HOVER_MS,
  MOUSE_ACTIVATION_DISTANCE,
  TOUCH_ACTIVATION_DELAY_MS,
  TOUCH_ACTIVATION_TOLERANCE,
  type DragCancelReason,
  type DragSubject,
  type PointerKind,
} from '../engine/dragEngine'

/**
 * Drag transaction tests.
 *
 * The thresholds here are the whole reason the desktop feels like the original — 8px before a mouse
 * drag starts, a 500ms hold before touch drags, a 500ms hover before a folder accepts a drop. Each
 * one is asserted at its boundary (just under, exactly at) rather than "sort of works".
 */

interface FakeClock {
  timers: { setTimeout: (handler: () => void, ms: number) => number; clearTimeout: (handle: number) => void }
  advance: (ms: number) => void
  now: () => number
}

function createClock(): FakeClock {
  let current = 0
  let nextId = 1
  const queue = new Map<number, { at: number; handler: () => void }>()

  return {
    timers: {
      setTimeout: (handler, ms) => {
        const id = nextId++
        queue.set(id, { at: current + ms, handler })
        return id
      },
      clearTimeout: (handle) => {
        queue.delete(handle)
      },
    },
    advance: (ms) => {
      current += ms
      const due = [...queue.entries()].filter(([, timer]) => timer.at <= current).sort((a, b) => a[1].at - b[1].at)
      for (const [id, timer] of due) {
        queue.delete(id)
        timer.handler()
      }
    },
    now: () => current,
  }
}

const LINK_SUBJECT: DragSubject = { id: 'link-a', type: 'link', container: 'page' }
const FOLDER_SUBJECT: DragSubject = { id: 'folder-a', type: 'folder', container: 'page' }
const WIDGET_SUBJECT: DragSubject = { id: 'widget-a', type: 'widget', container: 'page' }

function setup() {
  const clock = createClock()
  const callbacks = {
    onStart: vi.fn(),
    onPhaseChange: vi.fn(),
    onTargetChange: vi.fn(),
    onMergeArm: vi.fn(),
    onCommit: vi.fn(),
    onCancel: vi.fn<(reason: DragCancelReason) => void>(),
  }
  const engine = new DragEngine(callbacks, clock.timers)
  return { engine, clock, callbacks }
}

function sample(engine: { currentPhase: string }, x: number, y: number, time = 0) {
  void engine
  return { x, y, time }
}

describe('mouse activation', () => {
  it('does not activate below the 8px threshold', () => {
    const { engine, callbacks } = setup()
    engine.begin(LINK_SUBJECT, sample(engine, 100, 100), 'mouse' as PointerKind)

    const dragged = engine.move({ x: 107, y: 100, time: 10 })

    expect(dragged).toBe(false)
    expect(engine.isDragging).toBe(false)
    expect(callbacks.onStart).not.toHaveBeenCalled()
  })

  it('activates exactly at 8px', () => {
    const { engine, callbacks } = setup()
    engine.begin(LINK_SUBJECT, sample(engine, 100, 100), 'mouse')

    const dragged = engine.move({ x: 100 + MOUSE_ACTIVATION_DISTANCE, y: 100, time: 10 })

    expect(dragged).toBe(true)
    expect(engine.isDragging).toBe(true)
    expect(callbacks.onStart).toHaveBeenCalledWith(LINK_SUBJECT)
  })

  it('activates on a diagonal that crosses 8px of travel', () => {
    const { engine } = setup()
    engine.begin(LINK_SUBJECT, sample(engine, 0, 0), 'mouse')
    // 6-6 diagonal ≈ 8.49px.
    expect(engine.move({ x: 6, y: 6, time: 5 })).toBe(true)
  })

  it('treats a release below the threshold as a click, not a drag', () => {
    const { engine, callbacks } = setup()
    engine.begin(LINK_SUBJECT, sample(engine, 10, 10), 'mouse')
    engine.move({ x: 12, y: 10, time: 5 })

    engine.end()

    expect(callbacks.onCommit).not.toHaveBeenCalled()
    expect(callbacks.onCancel).not.toHaveBeenCalled()
    expect(engine.currentPhase).toBe('idle')
  })
})

describe('touch activation', () => {
  it('activates after a 500ms hold', () => {
    const { engine, clock, callbacks } = setup()
    engine.begin(LINK_SUBJECT, sample(engine, 50, 50), 'touch')

    clock.advance(TOUCH_ACTIVATION_DELAY_MS - 1)
    expect(engine.isDragging).toBe(false)

    clock.advance(1)
    expect(engine.isDragging).toBe(true)
    expect(callbacks.onStart).toHaveBeenCalled()
  })

  it('cancels the pending hold when the finger drifts beyond 10px', () => {
    const { engine, clock, callbacks } = setup()
    engine.begin(LINK_SUBJECT, sample(engine, 50, 50), 'touch')

    // 11px of drift, beyond the tolerance.
    engine.move({ x: 50 + TOUCH_ACTIVATION_TOLERANCE + 1, y: 50, time: 100 })

    clock.advance(TOUCH_ACTIVATION_DELAY_MS)
    expect(engine.isDragging).toBe(false)
    expect(callbacks.onStart).not.toHaveBeenCalled()
    expect(engine.currentPhase).toBe('idle')
  })

  it('tolerates up to 10px of drift during the hold', () => {
    const { engine, clock } = setup()
    engine.begin(LINK_SUBJECT, sample(engine, 50, 50), 'touch')

    engine.move({ x: 50 + TOUCH_ACTIVATION_TOLERANCE, y: 50, time: 100 })
    clock.advance(TOUCH_ACTIVATION_DELAY_MS)

    expect(engine.isDragging).toBe(true)
  })

  it('treats pen input like touch', () => {
    const { engine, clock } = setup()
    engine.begin(LINK_SUBJECT, sample(engine, 0, 0), 'pen')
    clock.advance(TOUCH_ACTIVATION_DELAY_MS)
    expect(engine.isDragging).toBe(true)
  })
})

describe('targets and folder merge', () => {
  function startDrag(dragged: DragSubject = LINK_SUBJECT) {
    const context = setup()
    context.engine.begin(dragged, sample(context.engine, 0, 0), 'mouse')
    context.engine.move({ x: 20, y: 0, time: 5 })
    return context
  }

  it('arms a folder after a 500ms hover', () => {
    const { engine, clock, callbacks } = startDrag()

    engine.setCandidate('folder-a', 'folder')
    expect(engine.target).toBe('folder-a')
    expect(callbacks.onMergeArm).not.toHaveBeenCalled()

    clock.advance(FOLDER_MERGE_HOVER_MS - 1)
    expect(callbacks.onMergeArm).not.toHaveBeenCalled()

    clock.advance(1)
    expect(callbacks.onMergeArm).toHaveBeenCalledWith('folder-a')
    expect(engine.mergeTarget).toBe('folder-a')
  })

  it('arms a link target for merge-into-new-folder', () => {
    const { engine, clock, callbacks } = startDrag()
    engine.setCandidate('link-b', 'link')
    clock.advance(FOLDER_MERGE_HOVER_MS)
    expect(callbacks.onMergeArm).toHaveBeenCalledWith('link-b')
  })

  it('does not restart the countdown when the same target is reported repeatedly', () => {
    const { engine, clock, callbacks } = startDrag()

    // A real pointermove stream reports the same candidate dozens of times per second. Each report
    // must not reset the timer, otherwise a folder can never be armed (this was a real bug).
    engine.setCandidate('folder-a', 'folder')
    clock.advance(400)
    engine.setCandidate('folder-a', 'folder')
    clock.advance(100)

    expect(callbacks.onMergeArm).toHaveBeenCalledWith('folder-a')
  })

  it('clears a pending merge countdown when the drag ends', () => {
    const { engine, clock, callbacks } = startDrag()

    engine.setCandidate('folder-a', 'folder')
    clock.advance(100)
    engine.end()

    clock.advance(FOLDER_MERGE_HOVER_MS)
    expect(callbacks.onMergeArm).not.toHaveBeenCalled()
    expect(engine.mergeTarget).toBeNull()
  })

  it('drops the arm when the pointer moves to another target', () => {
    const { engine, clock, callbacks } = startDrag()

    engine.setCandidate('folder-a', 'folder')
    clock.advance(FOLDER_MERGE_HOVER_MS)
    expect(engine.mergeTarget).toBe('folder-a')

    engine.setCandidate('link-b', 'link')
    expect(engine.mergeTarget).toBeNull()

    clock.advance(FOLDER_MERGE_HOVER_MS - 1)
    expect(callbacks.onMergeArm.mock.calls).toEqual([['folder-a'], [null]])
  })

  it('disarms a merge if the next sample no longer overlaps the same icon', () => {
    const { engine, clock, callbacks } = startDrag()
    engine.setCandidate('folder-a', 'folder', false)
    clock.advance(FOLDER_MERGE_HOVER_MS)
    expect(engine.target).toBe('folder-a')
    expect(engine.mergeTarget).toBeNull()

    engine.setCandidate('folder-a', 'folder', true)
    clock.advance(FOLDER_MERGE_HOVER_MS)
    expect(engine.mergeTarget).toBe('folder-a')
    engine.setCandidate('folder-a', 'folder', false)
    expect(callbacks.onMergeArm).toHaveBeenLastCalledWith(null)
  })

  it('never arms a merge while dragging a widget', () => {
    const { engine, clock } = startDrag(WIDGET_SUBJECT)
    engine.setCandidate('folder-a', 'folder')
    clock.advance(FOLDER_MERGE_HOVER_MS)
    expect(engine.mergeTarget).toBeNull()
  })

  it('never arms a merge while dragging a folder', () => {
    const { engine, clock } = startDrag(FOLDER_SUBJECT)
    engine.setCandidate('folder-a', 'folder')
    clock.advance(FOLDER_MERGE_HOVER_MS)
    expect(engine.mergeTarget).toBeNull()
  })

  it('never arms a merge for a folder child', () => {
    const { engine, clock } = startDrag({ id: 'app-bookmarks', type: 'app', container: 'folder' })
    engine.setCandidate('folder-a', 'folder')
    clock.advance(FOLDER_MERGE_HOVER_MS)
    expect(engine.mergeTarget).toBeNull()
  })

  it('reports phase changes through targeting', () => {
    const { engine, callbacks } = startDrag()
    engine.setCandidate('link-b', 'link')
    expect(engine.currentPhase).toBe('targeting')
    engine.setCandidate(null, null)
    expect(engine.currentPhase).toBe('dragging')
    expect(callbacks.onTargetChange).toHaveBeenCalledWith('link-b')
    expect(callbacks.onTargetChange).toHaveBeenCalledWith(null)
  })
})

describe('commit and cancel', () => {
  function startDrag(subject: DragSubject = LINK_SUBJECT) {
    const context = setup()
    context.engine.begin(subject, sample(context.engine, 0, 0), 'mouse')
    context.engine.move({ x: 20, y: 0, time: 5 })
    return context
  }

  it('commits the accepted target on release', () => {
    const { engine, callbacks } = startDrag()
    engine.setCandidate('link-b', 'link')
    engine.end()

    expect(callbacks.onCommit).toHaveBeenCalledWith('link-b')
    expect(engine.currentPhase).toBe('idle')
  })

  it('commits null when released over nothing', () => {
    const { engine, callbacks } = startDrag()
    engine.end()
    expect(callbacks.onCommit).toHaveBeenCalledWith(null)
  })

  it('cancels on Escape without committing', () => {
    const { engine, callbacks } = startDrag()
    engine.setCandidate('link-b', 'link')
    engine.cancel('escape')

    expect(callbacks.onCancel).toHaveBeenCalledWith('escape')
    expect(callbacks.onCommit).not.toHaveBeenCalled()
    expect(engine.currentPhase).toBe('idle')
  })

  it('does not fire onCancel for a cancelled tap that never activated', () => {
    const { engine, callbacks } = setup()
    engine.begin(LINK_SUBJECT, sample(engine, 0, 0), 'mouse')
    engine.cancel('pointer-cancel')
    expect(callbacks.onCancel).not.toHaveBeenCalled()
  })

  it('clears the pending merge timer on cancel so a late arm cannot fire', () => {
    const { engine, clock, callbacks } = startDrag()
    engine.setCandidate('folder-a', 'folder')
    engine.cancel('unmount')
    clock.advance(FOLDER_MERGE_HOVER_MS)
    expect(callbacks.onMergeArm).not.toHaveBeenCalled()
  })

  it('ignores a second gesture started mid-drag', () => {
    const { engine } = startDrag()
    engine.begin({ id: 'other', type: 'link', container: 'page' }, { x: 0, y: 0, time: 0 }, 'mouse')
    expect(engine.activeSubject?.id).toBe('link-a')
  })

  it('supports keyboard pickup, target changes, commit and cancel', () => {
    const committed = setup()
    committed.engine.beginKeyboard(LINK_SUBJECT)
    expect(committed.engine.isDragging).toBe(true)
    expect(committed.callbacks.onStart).toHaveBeenCalledWith(LINK_SUBJECT)
    expect(committed.callbacks.onTargetChange).toHaveBeenLastCalledWith('link-a')
    committed.engine.setCandidate('link-b', 'link')
    committed.engine.end()
    expect(committed.callbacks.onCommit).toHaveBeenCalledWith('link-b')
    expect(committed.engine.currentPhase).toBe('idle')

    const cancelled = setup()
    cancelled.engine.beginKeyboard(LINK_SUBJECT)
    cancelled.engine.setCandidate('link-b', 'link')
    cancelled.engine.cancel('escape')
    expect(cancelled.callbacks.onCommit).not.toHaveBeenCalled()
    expect(cancelled.callbacks.onCancel).toHaveBeenCalledWith('escape')
  })
})
