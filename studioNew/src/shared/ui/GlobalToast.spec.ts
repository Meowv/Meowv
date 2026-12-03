import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import GlobalToast from './GlobalToast.vue'
import { clearToasts, showToast } from '@/shared/composables/useToast'

beforeEach(() => clearToasts())

afterEach(() => {
  clearToasts()
  vi.useRealTimers()
  document.body.classList.remove('popup-dragging', 'window-dragging')
})

function pointer(type: string, x: number, y: number): PointerEvent {
  const event = new PointerEvent(type, { clientX: x, clientY: y, bubbles: true, cancelable: true })
  Object.defineProperty(event, 'pointerId', { configurable: true, value: 1 })
  Object.defineProperty(event, 'isPrimary', { configurable: true, value: true })
  Object.defineProperty(event, 'button', { configurable: true, value: 0 })
  return event
}

it('renders queued toasts outside the mount root and runs their action', async () => {
  const run = vi.fn()
  showToast('同步失败', { kind: 'error', action: { label: '重试', run } })
  const wrapper = mount(GlobalToast, { attachTo: document.body })
  await flushPromises()

  const toast = document.querySelector('[role=status]') as HTMLElement
  expect(toast).not.toBeNull()
  expect(toast.textContent).toContain('同步失败')
  expect(toast.className).toContain('toast--error')

  const retry = Array.from(document.querySelectorAll('button')).find(
    (button) => button.textContent?.trim() === '重试',
  )
  retry?.click()
  expect(run).toHaveBeenCalledTimes(1)
  await flushPromises()
  expect(document.querySelector('[role=status]')).toBeNull()

  wrapper.unmount()
})

it('提示队列可以拖动到新的位置', async () => {
  showToast('可拖动提示', { duration: 10000 })
  const wrapper = mount(GlobalToast, { attachTo: document.body })
  await flushPromises()

  const stack = document.querySelector('.toast-stack') as HTMLElement
  const toast = document.querySelector('[role=status]') as HTMLElement
  expect(stack).not.toBeNull()
  expect(toast).not.toBeNull()

  toast.dispatchEvent(pointer('pointerdown', 20, 20))
  window.dispatchEvent(pointer('pointermove', 70, 60))
  await flushPromises()
  expect(stack.style.left).toBe('50px')
  expect(stack.style.top).toBe('40px')

  window.dispatchEvent(pointer('pointerup', 70, 60))
  wrapper.unmount()
})
