import { afterEach, expect, it } from 'vitest';
import { clearPointerFocus, restorePopupFocus } from './popupFocus';

afterEach(() => {
  document.body.replaceChildren();
});

it('关闭弹窗后再次按 Esc 不恢复键盘焦点高亮', () => {
  const trigger = document.createElement('button');
  document.body.append(trigger);
  trigger.addEventListener('keydown', clearPointerFocus);

  restorePopupFocus(trigger, true);
  expect(document.activeElement).toBe(trigger);
  expect(trigger.hasAttribute('data-pointer-focus')).toBe(true);

  trigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  expect(trigger.hasAttribute('data-pointer-focus')).toBe(true);

  trigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
  expect(trigger.hasAttribute('data-pointer-focus')).toBe(false);
});
