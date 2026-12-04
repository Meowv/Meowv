/** 关闭浮层后把焦点还给触发元素；元素已卸载时什么也不做。 */
export function restorePopupFocus(trigger: HTMLElement | null | undefined): void {
  if (!trigger?.isConnected) return
  trigger.focus({ preventScroll: true })
}
