import { afterEach, expect, it } from 'vitest';
import { restorePopupFocus } from './popupFocus';

afterEach(() => {
  document.body.replaceChildren();
});

it('把焦点还给仍在文档里的触发元素', () => {
  const trigger = document.createElement('button');
  document.body.append(trigger);

  restorePopupFocus(trigger);
  expect(document.activeElement).toBe(trigger);
});

it('触发元素已卸载时不动焦点', () => {
  const trigger = document.createElement('button');
  document.body.append(trigger);
  const other = document.createElement('button');
  document.body.append(other);
  other.focus();
  trigger.remove();

  restorePopupFocus(trigger);
  expect(document.activeElement).toBe(other);
});
