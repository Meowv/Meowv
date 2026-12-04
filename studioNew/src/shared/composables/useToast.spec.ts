import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import {
  clearToasts, dismissToast, dismissToastKey, pauseToast, resumeToast, showToast, toastItems,
} from './useToast'

beforeEach(() => {
  vi.useFakeTimers()
  clearToasts()
})

afterEach(() => {
  clearToasts()
  vi.useRealTimers()
})

it.each([
  ['info', 2800],
  ['success', 2800],
  ['warning', 4500],
  ['error', 5000],
] as const)('removes %s after %d ms', (kind, duration) => {
  showToast('通知内容', { kind })
  expect(toastItems.value[0]?.kind).toBe(kind)
  vi.advanceTimersByTime(duration - 1)
  expect(toastItems.value).toHaveLength(1)

  vi.advanceTimersByTime(1)
  expect(toastItems.value).toHaveLength(0)
})

it('keeps a toast with an action visible longer', () => {
  const action = { label: '重试', run: vi.fn() }
  showToast('同步失败', { kind: 'error', action })

  vi.advanceTimersByTime(6499)
  expect(toastItems.value).toHaveLength(1)

  vi.advanceTimersByTime(1)
  expect(toastItems.value).toHaveLength(0)
})

it('reuses the same entry for a persistent status key', () => {
  const first = showToast('连接失败', { kind: 'error', key: 'health' })
  vi.advanceTimersByTime(1500)
  const second = showToast('连接失败', { kind: 'error', key: 'health' })

  expect(second).toBe(first)
  expect(toastItems.value).toHaveLength(1)

  vi.advanceTimersByTime(1999)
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

it('runs only the remaining custom time after both hover and focus have ended', () => {
  const id = showToast('带重试的通知', { duration: 1000, action: { label: '重试', run: vi.fn() } })
  vi.advanceTimersByTime(400)
  pauseToast(id, 'hover')
  pauseToast(id, 'focus')
  vi.advanceTimersByTime(10000)
  resumeToast(id, 'hover')
  vi.advanceTimersByTime(10000)
  expect(toastItems.value.map(item => item.id)).toEqual([id])
  resumeToast(id, 'focus')

  vi.advanceTimersByTime(599)
  expect(toastItems.value).toHaveLength(1)
  vi.advanceTimersByTime(1)
  expect(toastItems.value).toHaveLength(0)
})

it('refreshes time for a duplicate without restarting a paused clock', () => {
  const id = showToast('连接失败', { key: 'health', duration: 2000 })
  vi.advanceTimersByTime(1600)
  pauseToast(id, 'focus')
  expect(showToast('再次连接失败', { key: 'health', duration: 700 })).toBe(id)
  vi.advanceTimersByTime(3000)
  expect(toastItems.value[0]?.message).toBe('再次连接失败')

  resumeToast(id, 'focus')
  vi.advanceTimersByTime(699)
  expect(toastItems.value).toHaveLength(1)
  vi.advanceTimersByTime(1)
  expect(toastItems.value).toHaveLength(0)
})

it('starts queued clocks only when a slot opens and can cancel queued keys', () => {
  const visible = Array.from({ length: 4 }, (_, index) => showToast(`第 ${index + 1} 条`, { duration: 10000 }))
  const waiting = showToast('等待显示', { key: 'waiting', duration: 50 })
  expect(showToast('更新排队通知', { key: 'waiting', duration: 100 })).toBe(waiting)
  showToast('已恢复的状态', { key: 'cancelled' })
  dismissToastKey('cancelled')

  vi.advanceTimersByTime(8000)
  expect(toastItems.value.map(item => item.id)).toEqual(visible)
  dismissToast(visible[0]!)
  expect(toastItems.value.at(-1)?.message).toBe('更新排队通知')
  vi.advanceTimersByTime(99)
  expect(toastItems.value).toHaveLength(4)
  vi.advanceTimersByTime(1)
  expect(toastItems.value.map(item => item.id)).toEqual(visible.slice(1))
})
