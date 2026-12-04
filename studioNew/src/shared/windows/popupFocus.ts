const POINTER_FOCUS = 'data-pointer-focus'

export function restorePopupFocus(trigger: HTMLElement | null | undefined, fromPointer = false): void {
  if (!trigger?.isConnected) return
  trigger.toggleAttribute(POINTER_FOCUS, fromPointer)
  trigger.focus({ preventScroll: true })
  if (document.activeElement !== trigger) trigger.removeAttribute(POINTER_FOCUS)
}

export function clearPointerFocus(event: Event): void {
  // Esc 只负责关闭浮层；再按一次不应把安静归还的焦点变成键盘焦点高亮。
  if (event instanceof KeyboardEvent && event.key === 'Escape') return
  if (event.currentTarget instanceof HTMLElement) event.currentTarget.removeAttribute(POINTER_FOCUS)
}

export function markPointerFocus(event: PointerEvent): void {
  const trigger = event.currentTarget
  if (!event.isPrimary || event.button !== 0 || !(trigger instanceof HTMLElement)) return

  trigger.setAttribute(POINTER_FOCUS, '')
  if (document.activeElement !== trigger) {
    // Some browsers do not focus buttons on pointer down. Do not leave a mark for a later Tab.
    requestAnimationFrame(() => {
      if (document.activeElement !== trigger) trigger.removeAttribute(POINTER_FOCUS)
    })
  }
}
