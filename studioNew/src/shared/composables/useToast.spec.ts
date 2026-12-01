import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { clearToasts, dismissToast, dismissToastKey, showToast, toastItems } from './useToast'

beforeEach(() => {
  vi.useFakeTimers()
  clearToasts()
})

afterEach(() => {
  clearToasts()
  vi.useRealTimers()
})

it('shows a toast and removes it automatically', () => {
  showToast('已保存', { kind: 'success' })
  expect(toastItems.value).toHaveLength(1)
  expect(toastItems.value[0]?.kind).toBe('success')

  vi.advanceTimersByTime(3999)
  expect(toastItems.value).toHaveLength(1)

  vi.advanceTimersByTime(1)
  expect(toastItems.value).toHaveLength(0)
})

it('keeps a toast with an action visible longer', () => {
  const action = { label: '重试', run: vi.fn() }
  showToast('同步失败', { kind: 'error', action })

  vi.advanceTimersByTime(4000)
  expect(toastItems.value).toHaveLength(1)

  vi.advanceTimersByTime(4000)
  expect(toastItems.value).toHaveLength(0)
})

it('reuses the same entry for a persistent status key', () => {
  const first = showToast('连接失败', { kind: 'error', key: 'health' })
  vi.advanceTimersByTime(2000)
  const second = showToast('连接失败', { kind: 'error', key: 'health' })

  expect(second).toBe(first)
  expect(toastItems.value).toHaveLength(1)

  vi.advanceTimersByTime(3999)
  expect(toastItems.value).toHaveLength(1)
})

it('dismisses by id and by key', () => {
  const id = showToast('普通提示', { key: 'one' })
  showToast('另一条', { key: 'two' })

  dismissToast(id)
  expect(toastItems.value.map((item) => item.key)).toEqual(['two'])

  dismissToastKey('two')
  expect(toastItems.value).toHaveLength(0)
})

it('drops queued toasts when cleared', () => {
  showToast('a')
  showToast('b')
  clearToasts()
  expect(toastItems.value).toHaveLength(0)
})
