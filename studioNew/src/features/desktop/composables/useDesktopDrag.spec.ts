import { defineComponent, h, nextTick, ref } from 'vue'
import { mount, type VueWrapper } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { DesktopItem, DesktopItemType } from '@/types/desktop'
import { useDesktopDrag, type KeyboardDirection } from './useDesktopDrag'
import { PAGE_DROP_PREFIX } from '../engine/collisionEngine'

/**
 * Boundary tests for the pointer/keyboard drag transaction at the composable layer.
 *
 * The pure engines (activation threshold, collision debounce, FLIP) have their own specs. These
 * cases exercise the parts that only exist once DOM, rAF and window events are involved:
 *   - a release that arrives in the same tick as a burst of pointermoves must use the FINAL point,
 *     not the last animation frame (the fast-drag bug this refactor fixed);
 *   - leaving the desktop root / hovering empty space must resolve to a no-op commit;
 *   - pointercancel, Escape and blur must never commit and must suppress the follow-up click;
 *   - reduced motion must end settlement synchronously instead of leaving a frozen ghost;
 *   - keyboard navigation must reach page drop zones and folder targets.
 */

interface Harness {
  wrapper: VueWrapper
  root: HTMLElement
  itemA: HTMLElement
  itemB: HTMLElement
  pageDrop: HTMLElement
  dock: HTMLElement
  handle: ReturnType<typeof useDesktopDrag>
  commits: Array<{ kind: string; targetId?: string; pageIndex?: number }>
  readonly finishes: number
  previews: Array<string | null>
  hit: { value: Element | null }
  reduced: { value: boolean }
}

const RECTS: Record<string, { left: number; top: number; width: number; height: number }> = {
  'a': { left: 0, top: 0, width: 60, height: 60 },
  'b': { left: 80, top: 0, width: 60, height: 60 },
  'page': { left: 0, top: 0, width: 600, height: 400 },
  'dock': { left: 0, top: 500, width: 600, height: 60 },
}

const ITEMS: Record<string, DesktopItem> = {
  a: { id: 'a', type: 'link', title: 'A' },
  b: { id: 'b', type: 'link', title: 'B' },
  folder: { id: 'folder', type: 'folder', title: 'Folder' },
}

let harness: Harness | undefined

function makeItem(id: string, type: DesktopItemType = 'link'): DesktopItem {
  return { id, type, title: id }
}

function pointer(type: string, x: number, y: number, id = 1): PointerEvent {
  const event = new PointerEvent(type, { clientX: x, clientY: y, bubbles: true, cancelable: true })
  Object.defineProperty(event, 'pointerId', { configurable: true, value: id })
  Object.defineProperty(event, 'isPrimary', { configurable: true, value: true })
  Object.defineProperty(event, 'button', { configurable: true, value: 0 })
  Object.defineProperty(event, 'pointerType', { configurable: true, value: 'mouse' })
  return event
}

function downOn(target: HTMLElement, x = 10, y = 10): PointerEvent {
  const event = pointer('pointerdown', x, y)
  Object.defineProperty(event, 'target', { value: target })
  return event
}

function dispatch(type: string, x: number, y: number, id = 1): void {
  window.dispatchEvent(pointer(type, x, y, id))
}

function open(overrides: Partial<Pick<Harness, 'reduced'>> = {}): Harness {
  const hit = { value: null as Element | null }
  const reduced = overrides.reduced ?? { value: false }
  const commits: Harness['commits'] = []
  const previews: Array<string | null> = []
  let finishes = 0
  let handle!: ReturnType<typeof useDesktopDrag>
  const rootEl = ref<HTMLElement | null>(null)

  const wrapper = mount(
    defineComponent({
      setup() {
        handle = useDesktopDrag({
          root: rootEl,
          lookupType: (id) => ITEMS[id]?.type ?? (id.startsWith('app-') ? 'app' : null),
          lookupItem: (id) => ITEMS[id] ?? makeItem(id),
          pageIndex: () => 0,
          totalPages: () => 2,
          onPreview: (_subject, targetId) => previews.push(targetId),
          onFinish: () => { finishes += 1 },
          onCommit: (_subject, target) => commits.push(target as Harness['commits'][number]),
        })
        return () =>
          h('div', { ref: rootEl, 'data-desktop-root': '' }, [
            h('div', { 'data-page-drop': '0' }, [
              h('div', { 'data-item-id': 'a' }),
              h('div', { 'data-item-id': 'b' }),
            ]),
            h('div', { 'data-page-target': '1' }),
            h('div', { 'data-dock': '' }),
            // The real shell renders this only while dragging; keeping it mounted here lets the
            // settle lifecycle (ghost held for DROP_SETTLE_MS, then released) be asserted.
            h(
              'div',
              { ref: (el: unknown) => { if (el) handle.bindPreviewElement(el) }, 'data-drag-preview': '' },
              [h('div')],
            ),
          ])
      },
    }),
  )

  const root = wrapper.element as HTMLElement
  const itemA = root.querySelector<HTMLElement>('[data-item-id="a"]')!
  const itemB = root.querySelector<HTMLElement>('[data-item-id="b"]')!
  // jsdom reports `offsetParent === null` for everything, so keyboard neighbour search would see
  // no candidates. Give the two tiles a parent so the fallback-to-page path is reachable.
  Object.defineProperty(itemA, 'offsetParent', { configurable: true, value: root })
  Object.defineProperty(itemB, 'offsetParent', { configurable: true, value: root })
  const result: Harness = {
    wrapper,
    root,
    itemA,
    itemB,
    pageDrop: root.querySelector<HTMLElement>('[data-page-drop]')!,
    dock: root.querySelector<HTMLElement>('[data-dock]')!,
    handle,
    commits,
    get finishes() { return finishes },
    previews,
    hit,
    reduced,
  }
  return result
}

beforeEach(() => {
  harness = undefined
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    const key = this.dataset.itemId ?? (this.hasAttribute('data-page-drop') ? 'page' : this.hasAttribute('data-dock') ? 'dock' : 'a')
    const r = RECTS[key] ?? RECTS.a
    return { ...r, right: r.left + r.width, bottom: r.top + r.height, x: r.left, y: r.top, toJSON: () => r } as DOMRect
  })
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('reduced-motion') && (harness?.reduced.value ?? false),
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }))
})

afterEach(() => {
  harness?.wrapper.unmount()
  harness = undefined
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  Reflect.deleteProperty(document, 'elementFromPoint')
})

function useElementFromPoint(h: Harness): void {
  ;(document as Document & { elementFromPoint: (x: number, y: number) => Element | null }).elementFromPoint = () => h.hit.value
}

describe('pointer drag boundaries', () => {
  it('does not activate below the 8px threshold and never commits on a click', () => {
    const h = open()
    harness = h
    useElementFromPoint(h)
    h.handle.onPointerDown(downOn(h.itemA, 10, 10), ITEMS.a, 'page')
    dispatch('pointermove', 15, 10)
    dispatch('pointerup', 15, 10)
    expect(h.handle.isDragging.value).toBe(false)
    expect(h.commits).toHaveLength(0)
  })

  it('resolves the FINAL pointer sample even when a burst of moves beats the animation frame', () => {
    const h = open()
    harness = h
    useElementFromPoint(h)
    // Hovering item B is the target we expect to be resolved from the release point.
    h.hit.value = h.itemB
    h.handle.onPointerDown(downOn(h.itemA, 10, 10), ITEMS.a, 'page')
    dispatch('pointermove', 30, 10)
    // A fast flick: many moves in one tick, then an immediate release. The pending rAF must not
    // be allowed to resolve a stale point.
    for (let x = 40; x <= 100; x += 10) dispatch('pointermove', x, 10)
    dispatch('pointerup', 100, 10)
    expect(h.commits).toHaveLength(1)
    expect(h.commits[0].kind).toBe('reorder')
    expect(h.commits[0].targetId).toBe('b')
  })

  it('leaving the desktop root commits a no-op instead of a stale target', () => {
    const h = open()
    harness = h
    useElementFromPoint(h)
    h.hit.value = h.itemB
    h.handle.onPointerDown(downOn(h.itemA, 10, 10), ITEMS.a, 'page')
    dispatch('pointermove', 30, 10)
    // elementFromPoint returns null outside the root.
    h.hit.value = null
    dispatch('pointermove', 900, 900)
    dispatch('pointerup', 900, 900)
    expect(h.commits).toHaveLength(1)
    expect(h.commits[0].kind).toBe('none')
  })

  it('pointercancel aborts without committing and suppresses the follow-up click', () => {
    const h = open()
    harness = h
    useElementFromPoint(h)
    h.hit.value = h.itemB
    h.handle.onPointerDown(downOn(h.itemA, 10, 10), ITEMS.a, 'page')
    dispatch('pointermove', 30, 10)
    window.dispatchEvent(pointer('pointercancel', 30, 10))
    // A stray click after a cancelled drag must not open the link.
    expect(h.commits).toHaveLength(0)
    expect(h.handle.consumeClickSuppression()).toBe(true)
  })

  it('Escape cancels without committing', () => {
    const h = open()
    harness = h
    useElementFromPoint(h)
    h.hit.value = h.pageDrop
    h.handle.onPointerDown(downOn(h.itemA, 10, 10), ITEMS.a, 'page')
    dispatch('pointermove', 30, 10)
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(h.commits).toHaveLength(0)
    expect(h.finishes).toBeGreaterThan(0)
  })

  it('blur cancels an in-flight drag so a backgrounded tab cannot commit later', () => {
    const h = open()
    harness = h
    useElementFromPoint(h)
    h.hit.value = h.pageDrop
    h.handle.onPointerDown(downOn(h.itemA, 10, 10), ITEMS.a, 'page')
    dispatch('pointermove', 30, 10)
    window.dispatchEvent(new Event('blur'))
    dispatch('pointerup', 100, 10)
    expect(h.commits).toHaveLength(0)
  })

  it('holds the ghost for the settle window, then releases the dragged id', () => {
    vi.useFakeTimers()
    const h = open()
    harness = h
    useElementFromPoint(h)
    h.hit.value = h.pageDrop
    h.handle.onPointerDown(downOn(h.itemA, 10, 10), ITEMS.a, 'page')
    dispatch('pointermove', 30, 10)
    dispatch('pointerup', 30, 10)
    // Settlement keeps `draggingId` so the source tile stays a placeholder while the ghost flies.
    expect(h.handle.draggingId.value).toBe('a')
    expect(h.handle.settling.value).toBe(true)
    vi.advanceTimersByTime(200)
    expect(h.handle.draggingId.value).toBeNull()
    expect(h.handle.settling.value).toBe(false)
    vi.useRealTimers()
  })

  it('reduced motion ends settlement synchronously with no lingering dragged id', async () => {
    const h = open({ reduced: { value: true } })
    harness = h
    useElementFromPoint(h)
    h.hit.value = h.pageDrop
    h.handle.onPointerDown(downOn(h.itemA, 10, 10), ITEMS.a, 'page')
    dispatch('pointermove', 30, 10)
    expect(h.handle.isDragging.value).toBe(true)
    dispatch('pointerup', 30, 10)
    await nextTick()
    expect(h.handle.draggingId.value).toBeNull()
    expect(h.handle.settling.value).toBe(false)
  })

  it('a pickup during settlement cancels the old flight without unmounting the new ghost', () => {
    vi.useFakeTimers()
    const h = open()
    harness = h
    useElementFromPoint(h)
    h.hit.value = h.pageDrop
    h.handle.onPointerDown(downOn(h.itemA, 10, 10), ITEMS.a, 'page')
    dispatch('pointermove', 30, 10)
    dispatch('pointerup', 30, 10)
    expect(h.handle.settling.value).toBe(true)

    // Re-grab a different tile before the 200ms settle finishes.
    h.hit.value = h.itemA
    h.handle.onPointerDown(downOn(h.itemB, 90, 10), ITEMS.b, 'page')
    dispatch('pointermove', 120, 10)
    expect(h.handle.draggingId.value).toBe('b')

    // The stale settle timer must not fire and clear the new gesture.
    vi.advanceTimersByTime(200)
    expect(h.handle.draggingId.value).toBe('b')
    expect(h.handle.isDragging.value).toBe(true)

    dispatch('pointerup', 120, 10)
    vi.advanceTimersByTime(200)
    expect(h.handle.draggingId.value).toBeNull()
    vi.useRealTimers()
  })

  it('restores the lift resting state when the same item is picked up again', () => {
    vi.useFakeTimers()
    const h = open()
    harness = h
    useElementFromPoint(h)
    h.hit.value = h.pageDrop
    h.handle.onPointerDown(downOn(h.itemA, 10, 10), ITEMS.a, 'page')
    dispatch('pointermove', 30, 10)
    dispatch('pointerup', 30, 10)
    vi.advanceTimersByTime(200)
    const inner = h.root.querySelector<HTMLElement>('[data-drag-preview] > div')!
    expect(inner.style.scale).toBe('')

    // A second gesture can start before Vue swaps the overlay element. The ref callback does not
    // fire again in that case, so pickup must be replayed from the drag-start hook.
    h.handle.onPointerDown(downOn(h.itemA, 10, 10), ITEMS.a, 'page')
    dispatch('pointermove', 30, 10)
    expect(inner.style.scale).toBe('1.04')
    dispatch('pointerup', 30, 10)
    vi.useRealTimers()
  })

  it('ignores a second pointer-down while a gesture is active', () => {
    const h = open()
    harness = h
    useElementFromPoint(h)
    h.hit.value = h.pageDrop
    h.handle.onPointerDown(downOn(h.itemA, 10, 10), ITEMS.a, 'page')
    dispatch('pointermove', 30, 10)
    const second = downOn(h.itemB, 90, 10)
    Object.defineProperty(second, 'pointerId', { value: 2 })
    h.handle.onPointerDown(second, ITEMS.b, 'page')
    expect(h.handle.draggingId.value).toBe('a')
    dispatch('pointerup', 30, 10)
  })
})

describe('keyboard drag boundaries', () => {
  it('moves to the neighbouring tile first', () => {
    const h = open()
    harness = h
    h.handle.startKeyboardDrag(ITEMS.a, 'page')
    h.handle.moveKeyboardTarget('right' as KeyboardDirection)
    expect(h.handle.targetId.value).toBe('b')
  })

  it('falls through to the next page when there is no neighbour in that direction', () => {
    const h = open()
    harness = h
    // Start on the right-most tile so "right" has no in-area neighbour.
    h.handle.startKeyboardDrag(ITEMS.b, 'page')
    h.handle.moveKeyboardTarget('right' as KeyboardDirection)
    expect(h.handle.targetId.value).toBe(`${PAGE_DROP_PREFIX}1`)

    h.handle.commitKeyboardDrag()
    expect(h.commits).toEqual([{ kind: 'to-page', pageIndex: 1 }])
  })

  it('cancel by keyboard never commits', () => {
    const h = open()
    harness = h
    h.handle.startKeyboardDrag(ITEMS.a, 'page')
    h.handle.moveKeyboardTarget('right' as KeyboardDirection)
    h.handle.cancelKeyboardDrag()
    expect(h.commits).toHaveLength(0)
    expect(h.handle.isKeyboardDragging.value).toBe(false)
  })

  it('exposes page drop ids through the shared prefix', () => {
    expect(`${PAGE_DROP_PREFIX}1`).toBe('__page-drop-1')
  })
})
