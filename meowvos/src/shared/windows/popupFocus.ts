/** 关闭浮层后把焦点还给触发元素；元素已卸载时什么也不做。 */
export function restorePopupFocus(trigger: HTMLElement | null | undefined): void {
  if (!trigger?.isConnected) return;
  trigger.focus({ preventScroll: true });
}

/** document.activeElement 对 Shadow DOM 只返回宿主，继续读取真实的焦点元素。 */
export function deepActiveElement(): Element | null {
  let active = document.activeElement;
  while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement;
  return active;
}

/** 沿组合树寻找祖先，保留 shadow 宿主及插槽上的 inert 等状态。 */
export function composedClosest(
  element: Element | null | undefined,
  selector: string,
): Element | null {
  let current = element;
  while (current) {
    if (current.matches(selector)) return current;
    const root = current.getRootNode();
    current =
      current.assignedSlot ??
      current.parentElement ??
      (root instanceof ShadowRoot ? root.host : null);
  }
  return null;
}

/** 只允许一次真实 Escape 消费一层，保留输入法及内层已处理的按键。 */
export function isPopupEscape(event: KeyboardEvent): boolean {
  return (
    event.key === 'Escape' &&
    !event.defaultPrevented &&
    !event.isComposing &&
    event.keyCode !== 229 &&
    !event.repeat
  );
}
