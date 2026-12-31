import { afterEach, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { h } from 'vue';
import ToolActionMenu from '../components/ToolActionMenu.vue';
import type { Action } from '../session/commands';

afterEach(() => {
  document.body.innerHTML = '';
});

it('teleports tool action menus out of the window frame to the window host with matching layer', async () => {
  const run = vi.fn();
  const items: Action[] = [['a', '编辑 · 裁剪', run]];
  const host = document.createElement('div');
  host.setAttribute('data-window-host', '');
  document.body.appendChild(host);

  const frame = document.createElement('div');
  frame.setAttribute('data-window-frame', '');
  frame.style.zIndex = '37';
  host.appendChild(frame);

  const wrapper = mount(() => h('div', [h(ToolActionMenu, { label: '更多', items })]), {
    attachTo: frame,
  });

  const button = wrapper.get('button').element as HTMLButtonElement;
  button.getBoundingClientRect = () =>
    ({ left: 120, right: 200, top: 60, bottom: 90, width: 80, height: 30 }) as DOMRect;

  await wrapper.get('button').trigger('click');
  await flushPromises();

  const menu = document.querySelector<HTMLElement>('[role="menu"]')!;
  expect(menu).not.toBeNull();
  // 浮窗的毛玻璃会重定位并裁剪 fixed 元素，菜单必须在宿主层而非窗口框内。
  expect(frame.contains(menu)).toBe(false);
  expect(menu.parentElement).toBe(host);
  expect(menu.style.zIndex).toBe('38');

  const option = [...menu.querySelectorAll('button')].find((el) =>
    el.textContent?.includes('编辑 · 裁剪'),
  );
  option?.click();
  expect(run).toHaveBeenCalledTimes(1);
  await flushPromises();
  expect(document.querySelector('[role="menu"]')).toBeNull();

  wrapper.unmount();
});
