import { readonly, ref } from 'vue'

/** 提示类型：普通提示、成功、警告、错误。 */
export type ToastKind = 'info' | 'success' | 'warning' | 'error'

/** 提示上的可选操作（例如“重试”）；点击后先执行再关闭提示。 */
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
  /** 自动消失毫秒数。默认 2000；带操作按钮时默认 4000。 */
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

const DEFAULT_DURATION = 2000
const ACTION_DURATION = 4000

const items = ref<ToastItem[]>([])
const timers = new Map<number, ReturnType<typeof setTimeout>>()
let nextId = 1

/** 组件读取用的只读提示队列。 */
export const toastItems = readonly(items)

function clearTimer(id: number): void {
  const timer = timers.get(id)
  if (timer !== undefined) {
    clearTimeout(timer)
    timers.delete(id)
  }
}

function schedule(id: number, duration: number): void {
  clearTimer(id)
  const timer = setTimeout(() => dismissToast(id), duration)
  timers.set(id, timer)
}

/** 显示一条提示；返回提示 id，可用于提前关闭。 */
export function showToast(message: string, options: ToastOptions = {}): number {
  const { kind = 'info', action, key, duration } = options
  const lifetime = duration ?? (action ? ACTION_DURATION : DEFAULT_DURATION)

  // 同一持续状态只保留一条提示，避免每次轮询都堆出新卡片。
  if (key !== undefined) {
    const existing = items.value.find((item) => item.key === key)
    if (existing) {
      existing.message = message
      existing.kind = kind
      existing.action = action
      existing.duration = lifetime
      schedule(existing.id, lifetime)
      return existing.id
    }
  }

  const id = nextId++
  items.value.push({ id, kind, message, action, duration: lifetime, key })
  schedule(id, lifetime)
  return id
}

/** 关闭指定提示。 */
export function dismissToast(id: number): void {
  clearTimer(id)
  const index = items.value.findIndex((item) => item.id === id)
  if (index !== -1) items.value.splice(index, 1)
}

/** 按去重键关闭提示（状态恢复时用）。 */
export function dismissToastKey(key: string): void {
  for (const item of [...items.value]) {
    if (item.key === key) dismissToast(item.id)
  }
}

/** 清空所有提示。 */
export function clearToasts(): void {
  for (const item of items.value) clearTimer(item.id)
  items.value.splice(0, items.value.length)
}
