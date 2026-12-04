import { computed, readonly, ref } from 'vue'

/** 提示类型：普通提示、成功、警告、错误。 */
export type ToastKind = 'info' | 'success' | 'warning' | 'error'

/** 提示上的可选操作（例如“重试”）；点击后关闭提示并执行。 */
export interface ToastAction {
  label: string
  run: () => void
}

export interface ToastOptions {
  kind?: ToastKind
  action?: ToastAction
  /**
   * 去重键。持续状态（健康检查、同步失败等）用它复用同一条提示，
   * 状态恢复时通过 dismissToastKey 撤掉。
   */
  key?: string
  /** 覆盖自动消失时间，单位毫秒。等待显示的提示不计时。 */
  duration?: number
}

export interface ToastItem {
  id: number
  kind: ToastKind
  message: string
  action?: ToastAction
  duration: number
  key?: string
}

type PauseReason = 'hover' | 'focus'

interface ToastClock {
  remaining: number
  pauses: Set<PauseReason>
  startedAt?: number
  timer?: ReturnType<typeof setTimeout>
}

const VISIBLE_LIMIT = 4
const DEFAULT_DURATIONS: Record<ToastKind, number> = {
  info: 2800,
  success: 2800,
  warning: 4500,
  error: 5000,
}
const ACTION_DURATION = 6500

const items = ref<ToastItem[]>([])
const clocks = new Map<number, ToastClock>()
let nextId = 1

/** 组件读取用的只读提示队列，按到达顺序最多显示四条。 */
export const toastItems = readonly(computed(() => items.value.slice(0, VISIBLE_LIMIT)))

function stopClock(clock: ToastClock): void {
  clearTimeout(clock.timer)
  clock.timer = undefined
  clock.startedAt = undefined
}

function startVisibleClocks(): void {
  for (const { id } of toastItems.value) {
    const clock = clocks.get(id)
    if (!clock || clock.timer !== undefined || clock.pauses.size > 0) continue
    clock.startedAt = Date.now()
    clock.timer = setTimeout(() => dismissToast(id), clock.remaining)
  }
}

/** 显示一条提示；返回提示 id，可用于提前关闭。 */
export function showToast(message: string, options: ToastOptions = {}): number {
  const { kind = 'info', action, key, duration } = options
  const lifetime = duration ?? (action ? ACTION_DURATION : DEFAULT_DURATIONS[kind])
  const existing = key === undefined ? undefined : items.value.find((item) => item.key === key)

  if (existing) {
    Object.assign(existing, { message, kind, action, duration: lifetime })
    const clock = clocks.get(existing.id)!
    stopClock(clock)
    clock.remaining = lifetime
    startVisibleClocks()
    return existing.id
  }

  const id = nextId++
  clocks.set(id, { remaining: lifetime, pauses: new Set() })
  items.value.push({ id, kind, message, action, duration: lifetime, key })
  startVisibleClocks()
  return id
}

export function pauseToast(id: number, reason: PauseReason): void {
  const clock = clocks.get(id)
  if (!clock) return
  clock.pauses.add(reason)
  if (clock.startedAt !== undefined) {
    const elapsed = Math.max(0, Date.now() - clock.startedAt)
    clock.remaining = Math.max(0, clock.remaining - elapsed)
    stopClock(clock)
  }
}

export function resumeToast(id: number, reason: PauseReason): void {
  if (clocks.get(id)?.pauses.delete(reason)) startVisibleClocks()
}

/** 关闭指定提示，或撤销尚未显示的提示。 */
export function dismissToast(id: number): void {
  const clock = clocks.get(id)
  if (!clock) return
  stopClock(clock)
  clocks.delete(id)
  const index = items.value.findIndex((item) => item.id === id)
  if (index !== -1) items.value.splice(index, 1)
  startVisibleClocks()
}

/** 按去重键关闭提示（状态恢复时用）。 */
export function dismissToastKey(key: string): void {
  const item = items.value.find((entry) => entry.key === key)
  if (item) dismissToast(item.id)
}

/** 清空所有提示。 */
export function clearToasts(): void {
  for (const clock of clocks.values()) stopClock(clock)
  clocks.clear()
  items.value.splice(0, items.value.length)
}
