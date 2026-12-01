import { readonly, shallowRef } from 'vue'

/** 确认弹窗按钮与文案；由调用方按当前语言传入。 */
export interface ConfirmOptions {
  title: string
  message: string
  confirmLabel: string
  cancelLabel: string
  /** danger 用于删除等不可逆操作，默认使用普通主按钮。 */
  tone?: 'default' | 'danger'
}

interface ConfirmRequest extends ConfirmOptions {
  resolve: (confirmed: boolean) => void
}

const request = shallowRef<ConfirmRequest | null>(null)

/** 组件读取用的只读请求；同一时刻只显示一个确认弹窗。 */
export const confirmRequest = readonly(request)

/** 显示确认弹窗；用户关闭、取消或新请求抢占时都会以 false 结束。 */
export function requestConfirm(options: ConfirmOptions): Promise<boolean> {
  request.value?.resolve(false)
  return new Promise((resolve) => {
    request.value = { ...options, resolve }
  })
}

/** 结束当前确认弹窗并回传用户选择。 */
export function resolveConfirm(confirmed: boolean): void {
  const current = request.value
  if (!current) return
  request.value = null
  current.resolve(confirmed)
}
