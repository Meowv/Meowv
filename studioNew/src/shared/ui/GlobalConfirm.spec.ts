import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, expect, it } from 'vitest'
import GlobalConfirm from './GlobalConfirm.vue'
import { requestConfirm, resolveConfirm } from '@/shared/composables/useConfirm'

afterEach(() => {
  resolveConfirm(false)
})

it('点击确认后返回 true 并关闭弹窗', async () => {
  const wrapper = mount(GlobalConfirm, { attachTo: document.body })
  const result = requestConfirm({
    title: '删除',
    message: '确定删除“链接”吗？',
    confirmLabel: '删除',
    cancelLabel: '取消',
    tone: 'danger',
  })
  await flushPromises()

  expect(document.body.textContent).toContain('确定删除“链接”吗？')
  ;(document.querySelector('[data-studio-modal-confirm]') as HTMLButtonElement).click()
  await expect(result).resolves.toBe(true)
  await flushPromises()
  expect(document.querySelector('[data-confirm-dialog]')).toBeNull()

  wrapper.unmount()
})

it('点击取消后返回 false 并关闭弹窗', async () => {
  const wrapper = mount(GlobalConfirm, { attachTo: document.body })
  const result = requestConfirm({
    title: '删除',
    message: '确定删除用户？',
    confirmLabel: '删除',
    cancelLabel: '取消',
  })
  await flushPromises()

  ;(document.querySelector('[data-studio-modal-close]') as HTMLButtonElement).click()
  await expect(result).resolves.toBe(false)
  await flushPromises()
  expect(document.querySelector('[data-confirm-dialog]')).toBeNull()

  wrapper.unmount()
})

it('新请求会取消尚未处理的旧请求', async () => {
  const wrapper = mount(GlobalConfirm, { attachTo: document.body })
  const first = requestConfirm({
    title: '删除',
    message: '第一条',
    confirmLabel: '删除',
    cancelLabel: '取消',
  })
  await flushPromises()

  const second = requestConfirm({
    title: '删除',
    message: '第二条',
    confirmLabel: '删除',
    cancelLabel: '取消',
  })
  await flushPromises()

  await expect(first).resolves.toBe(false)
  expect(document.body.textContent).toContain('第二条')
  resolveConfirm(true)
  await expect(second).resolves.toBe(true)

  wrapper.unmount()
})
