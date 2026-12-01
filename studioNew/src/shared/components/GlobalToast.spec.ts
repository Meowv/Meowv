import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import GlobalToast from './GlobalToast.vue'
import { clearToasts, showToast } from '../composables/useToast'

beforeEach(() => clearToasts())

afterEach(() => {
  clearToasts()
  vi.useRealTimers()
})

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
