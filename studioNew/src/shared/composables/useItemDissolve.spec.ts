import { mount } from '@vue/test-utils'
import { afterEach, expect, it, vi } from 'vitest'
import { defineComponent, h, ref } from 'vue'
import { useItemDissolve } from './useItemDissolve'

let unmount: (() => void) | undefined

function setup(reduced = false) {
  vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance'] })
  vi.stubGlobal('matchMedia', () => ({
    matches: reduced,
    addEventListener() {},
    removeEventListener() {},
  }))
  vi.spyOn(document, 'hidden', 'get').mockReturnValue(false)
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (
    this: HTMLCanvasElement,
  ) {
    return { canvas: this, scale() {}, clearRect() {}, fillRect() {} } as unknown as CanvasRenderingContext2D
  })

  let dissolve!: ReturnType<typeof useItemDissolve>
  const wrapper = mount(defineComponent({
    setup() {
      const layer = ref<HTMLElement | null>(null)
      dissolve = useItemDissolve(layer)
      return () => h('div', { ref: layer })
    },
  }))
  unmount = () => wrapper.unmount()
  const tile = document.createElement('span')
  vi.spyOn(tile, 'getBoundingClientRect').mockReturnValue(new DOMRect(100, 120, 60, 60))
  vi.spyOn(wrapper.element, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 800, 600))
  return { dissolve, tile, canvases: () => wrapper.findAll('canvas').length }
}

afterEach(() => {
  unmount?.()
  unmount = undefined
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

it('cancels restored items individually and stops drawing once the other burst finishes', () => {
  const { dissolve, tile, canvases } = setup()
  dissolve.play('a', tile, '#2f9e9e')
  dissolve.play('b', tile, '#e6793f', 'tile')
  expect(canvases()).toBe(2)
  expect(vi.getTimerCount()).toBe(1)

  dissolve.removeRestored(new Map([['b', {}]]))
  expect(canvases()).toBe(1)
  vi.advanceTimersByTime(400)
  expect(canvases()).toBe(0)
  expect(vi.getTimerCount()).toBe(0)
})

it('skips drawing for reduced motion', () => {
  const { dissolve, tile, canvases } = setup(true)
  dissolve.play('a', tile, '#2f9e9e')
  expect(canvases()).toBe(0)
  expect(vi.getTimerCount()).toBe(0)
})

it('finishes icons before large tiles and keeps only three simultaneous bursts', () => {
  const { dissolve, tile, canvases } = setup()
  dissolve.play('old', tile, '#62b644')
  dissolve.play('icon', tile, '#62b644')
  dissolve.play('tile-1', tile, '#62b644', 'tile')
  dissolve.play('tile-2', tile, '#62b644', 'tile')
  expect(canvases()).toBe(3)
  expect(vi.getTimerCount()).toBe(1)

  vi.advanceTimersByTime(340)
  expect(canvases()).toBe(2)
  vi.advanceTimersByTime(64)
  expect(canvases()).toBe(0)
  expect(vi.getTimerCount()).toBe(0)
})

it('allows an asynchronous removal to use its original bounds and discards stale captures on resize', () => {
  const { dissolve, tile, canvases } = setup()
  const snapshot = dissolve.capture(tile, '#62b644')
  expect(canvases()).toBe(0)
  dissolve.playCaptured('removed', snapshot)
  expect(canvases()).toBe(1)

  window.dispatchEvent(new Event('resize'))
  dissolve.playCaptured('stale', snapshot)
  expect(canvases()).toBe(0)
  expect(vi.getTimerCount()).toBe(0)
})
