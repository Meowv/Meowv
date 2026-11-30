import { mount } from '@vue/test-utils'
import { afterEach, expect, it, vi } from 'vitest'
import DesktopContextMenu from './DesktopContextMenu.vue'

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  document.body.innerHTML = ''
})

it('clamps to the viewport and supports keyboard navigation', async () => {
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    callback(0)
    return 1
  })
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(200)
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(160)
  vi.spyOn(window, 'innerWidth', 'get').mockReturnValue(220)
  vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(180)

  const wrapper = mount(DesktopContextMenu, {
    attachTo: document.body,
    props: {
      x: 210,
      y: 170,
      entries: [
        { id: 'disabled', label: 'Disabled', disabled: true },
        { id: 'edit', label: 'Edit' },
        { id: 'delete', label: 'Delete', danger: true, hint: 'Del' },
      ],
    },
  })
  await wrapper.vm.$nextTick()

  expect((wrapper.element as HTMLElement).style.left).toBe('12px')
  expect((wrapper.element as HTMLElement).style.top).toBe('12px')
  expect(document.activeElement?.textContent).toContain('Edit')

  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown' }))
  expect(document.activeElement?.textContent).toContain('Delete')
  expect(document.activeElement?.textContent).toContain('Del')

  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
  expect(wrapper.emitted('close')).toHaveLength(1)
  wrapper.unmount()
})
