import { mount } from '@vue/test-utils';
import { afterEach, expect, it, vi } from 'vitest';
import ContextMenu from './ContextMenu.vue';
import { windowContextMenuPosition, type WindowContextMenuPosition } from './contextMenu';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.body.innerHTML = '';
  document.body.classList.remove('popup-dragging', 'window-dragging');
});

function pointer(type: string, x: number, y: number): PointerEvent {
  const event = new PointerEvent(type, { clientX: x, clientY: y, bubbles: true, cancelable: true });
  Object.defineProperty(event, 'pointerId', { configurable: true, value: 1 });
  Object.defineProperty(event, 'isPrimary', { configurable: true, value: true });
  Object.defineProperty(event, 'button', { configurable: true, value: 0 });
  return event;
}

it('clamps to the viewport and supports keyboard navigation', async () => {
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    callback(0);
    return 1;
  });
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(200);
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(160);
  vi.spyOn(window, 'innerWidth', 'get').mockReturnValue(220);
  vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(180);

  const wrapper = mount(ContextMenu, {
    attachTo: document.body,
    props: {
      x: 210,
      y: 170,
      entries: [
        { id: 'disabled', label: 'Disabled', disabled: true },
        { id: 'edit', label: 'Edit' },
        { id: 'delete', label: 'Delete', danger: true, hint: 'Del' },
      ],
    },
  });
  await wrapper.vm.$nextTick();

  expect((wrapper.get('[data-popup-drag-handle]').element as HTMLElement).style.left).toBe('12px');
  expect((wrapper.get('[data-popup-drag-handle]').element as HTMLElement).style.top).toBe('12px');
  expect(document.activeElement?.textContent).toContain('Edit');

  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown' }));
  expect(document.activeElement?.textContent).toContain('Delete');
  expect(document.activeElement?.textContent).toContain('Del');

  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
  expect(wrapper.emitted('close')).toHaveLength(1);
  wrapper.unmount();
});

it('applies compact spacing only when requested and keeps menu selection semantics', async () => {
  const wrapper = mount(ContextMenu, {
    props: { x: 100, y: 100, entries: [{ id: 'add', label: '添加倒计时', icon: 'clock' }] },
  });
  try {
    const menu = wrapper.get('[role="menu"]');
    const item = wrapper.get('[role="menuitem"]');
    expect(menu.classes()).not.toContain('context-menu-compact');
    expect(item.classes()).toContain('px-4');

    await wrapper.setProps({ density: 'compact', minWidth: 156 });
    expect(menu.classes()).toContain('context-menu-compact');
    expect(menu.element.getAttribute('style')).toContain('min-width: 156px');
    expect(item.classes()).toContain('min-h-7');
    await item.trigger('click');
    expect(wrapper.emitted('select')).toEqual([['add']]);
  } finally {
    wrapper.unmount();
  }
});

it('allows immediate Escape when all compact actions are disabled', () => {
  const wrapper = mount(ContextMenu, {
    attachTo: document.body,
    props: {
      x: 100,
      y: 100,
      density: 'compact',
      entries: [{ id: 'add', label: '桌面已满', disabled: true }],
    },
  });
  try {
    expect(document.activeElement).toBe(wrapper.get('[role="menu"]').element);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(wrapper.emitted('close')).toHaveLength(1);
  } finally {
    wrapper.unmount();
  }
});

it('鼠标打开后按 Esc 归还安静焦点', async () => {
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    callback(0);
    return 1;
  });
  const target = document.createElement('button');
  document.body.append(target);
  target.focus();

  const wrapper = mount(ContextMenu, {
    attachTo: document.body,
    props: { x: 100, y: 100, entries: [{ id: 'edit', label: 'Edit' }], returnTarget: target },
  });
  await wrapper.vm.$nextTick();
  target.blur();

  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  wrapper.unmount();
  expect(document.activeElement).toBe(target);
  target.remove();
});

it('键盘导航后关闭菜单恢复可见焦点', async () => {
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    callback(0);
    return 1;
  });
  const target = document.createElement('button');
  document.body.append(target);

  const wrapper = mount(ContextMenu, {
    attachTo: document.body,
    props: {
      x: 100,
      y: 100,
      entries: [
        { id: 'edit', label: 'Edit' },
        { id: 'delete', label: 'Delete' },
      ],
      returnTarget: target,
    },
  });
  await wrapper.vm.$nextTick();
  const first = wrapper.findAll('button')[0]!.element as HTMLElement;
  first.focus();
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
  expect(document.activeElement?.textContent).toContain('Delete');

  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  wrapper.unmount();
  expect(document.activeElement).toBe(target);
  target.remove();
});

it('选中项渲染勾号并暴露单选语义', async () => {
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    callback(0);
    return 1;
  });

  const wrapper = mount(ContextMenu, {
    attachTo: document.body,
    props: {
      x: 100,
      y: 100,
      entries: [
        { id: 'size:small', label: '小', checked: true },
        { id: 'size:medium', label: '中', checked: false },
        { id: 'edit', label: '编辑' },
      ],
    },
  });
  await wrapper.vm.$nextTick();

  const radios = wrapper.findAll('[role="menuitemradio"]');
  expect(radios).toHaveLength(2);
  expect(radios[0]?.attributes('aria-checked')).toBe('true');
  expect(radios[1]?.attributes('aria-checked')).toBe('false');
  expect(radios[0]?.find('.menu-check').exists()).toBe(true);
  expect(radios[1]?.find('.menu-check').exists()).toBe(false);
  expect(wrapper.find('[role="menuitem"]').attributes('aria-checked')).toBeUndefined();

  radios[1]?.element.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  expect(wrapper.emitted('select')?.[0]).toEqual(['size:medium']);
  wrapper.unmount();
});

it('moves through the inline layout grid with arrow keys and selects the focused layout', async () => {
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    callback(0);
    return 1;
  });
  const grid = ['1x1', '1x2', '2x1', '2x2', '2x3', '2x4'].map((label, index) => ({
    id: label,
    label,
    checked: index === 0,
  }));
  const wrapper = mount(ContextMenu, {
    attachTo: document.body,
    props: {
      x: 100,
      y: 100,
      entries: [
        { id: 'layout', label: '布局', grid },
        { id: 'edit', label: '编辑' },
      ],
    },
  });
  await wrapper.vm.$nextTick();
  const group = wrapper.get('[role="group"][aria-label="布局"]');
  expect(group.findAll('button').map((button) => button.text())).toEqual(
    grid.map(({ label }) => label),
  );
  expect(document.activeElement?.textContent?.trim()).toBe('1x1');
  for (const key of ['ArrowRight', 'ArrowDown']) {
    document.dispatchEvent(new KeyboardEvent('keydown', { key }));
  }
  expect(document.activeElement?.textContent?.trim()).toBe('2x3');
  (document.activeElement as HTMLElement).click();
  expect(wrapper.emitted('select')).toEqual([['2x3']]);
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown' }));
  expect(document.activeElement?.textContent).toContain('编辑');
  wrapper.unmount();
});

it('菜单空白区可拖动，菜单项仍保持点击语义', async () => {
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    callback(0);
    return 1;
  });
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(200);
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(160);
  vi.spyOn(window, 'innerWidth', 'get').mockReturnValue(800);
  vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(600);

  const wrapper = mount(ContextMenu, {
    attachTo: document.body,
    props: {
      x: 100,
      y: 100,
      entries: [{ id: 'edit', label: 'Edit' }],
    },
  });
  await wrapper.vm.$nextTick();

  const menu = wrapper.get('[data-popup-drag-handle]').element as HTMLElement;
  menu.dispatchEvent(pointer('pointerdown', 20, 20));
  window.dispatchEvent(pointer('pointermove', 55, 65));
  await wrapper.vm.$nextTick();
  expect(menu.style.left).toBe('135px');
  expect(menu.style.top).toBe('145px');
  expect(wrapper.emitted('close')).toBeUndefined();

  window.dispatchEvent(pointer('pointerup', 55, 65));
  // 拖动结束产生的 click 应被拦截，下一次独立点击才能选择菜单项。
  const release = new MouseEvent('click', { bubbles: true, cancelable: true });
  menu.dispatchEvent(release);
  expect(release.defaultPrevented).toBe(true);
  expect(wrapper.emitted('select')).toBeUndefined();
  const item = menu.querySelector('button') as HTMLButtonElement;
  item.click();
  expect(wrapper.emitted('select')?.[0]).toEqual(['edit']);
  wrapper.unmount();
});

it('left-start 定位只跟随触发元素，不按视口边界左右翻转', async () => {
  const trigger = document.createElement('button');
  document.body.append(trigger);
  let rect = { left: 18, right: 46, top: 4, bottom: 28, width: 28, height: 24 };
  vi.spyOn(trigger, 'getBoundingClientRect').mockImplementation(
    () =>
      ({
        ...rect,
        x: rect.left,
        y: rect.top,
        toJSON: () => ({}),
      }) as DOMRect,
  );
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(200);
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(160);

  const wrapper = mount(ContextMenu, {
    attachTo: document.body,
    props: {
      x: 900,
      y: 700,
      anchor: trigger,
      placement: 'left-start',
      offset: 8,
      entries: [{ id: 'edit', label: 'Edit' }],
    },
  });
  await wrapper.vm.$nextTick();

  const menu = wrapper.get('[data-popup-drag-handle]').element as HTMLElement;
  expect(menu.style.left).toBe('18px');
  expect(menu.style.top).toBe('36px');

  rect = { ...rect, bottom: 38 };
  document.dispatchEvent(new Event('scroll', { bubbles: true }));
  await wrapper.vm.$nextTick();
  expect(vi.mocked(trigger.getBoundingClientRect).mock.calls.length).toBeGreaterThan(1);
  expect(menu.style.left).toBe('18px');
  expect(menu.style.top).toBe('46px');

  wrapper.unmount();
  trigger.remove();
});

it('left-start 定位禁用拖拽后保持锚点位置', async () => {
  const trigger = document.createElement('button');
  document.body.append(trigger);
  vi.spyOn(trigger, 'getBoundingClientRect').mockReturnValue({
    left: 18,
    right: 46,
    top: 4,
    bottom: 28,
    width: 28,
    height: 24,
    x: 18,
    y: 4,
    toJSON: () => ({}),
  } as DOMRect);
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(200);
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(160);

  const wrapper = mount(ContextMenu, {
    attachTo: document.body,
    props: {
      anchor: trigger,
      placement: 'left-start',
      offset: 6,
      draggable: false,
      entries: [{ id: 'edit', label: 'Edit' }],
    },
  });
  await wrapper.vm.$nextTick();

  const menu = wrapper.get('[data-popup-drag-handle]').element as HTMLElement;
  menu.dispatchEvent(pointer('pointerdown', 20, 20));
  window.dispatchEvent(pointer('pointermove', 55, 65));
  await wrapper.vm.$nextTick();
  expect(menu.style.left).toBe('18px');
  expect(menu.style.top).toBe('34px');

  wrapper.unmount();
  trigger.remove();
});

it('opens a side submenu on hover without replacing the parent or adding a back action', async () => {
  const wrapper = mount(ContextMenu, {
    attachTo: document.body,
    props: {
      x: 40,
      y: 40,
      entries: [
        { id: 'pages', label: 'Move', children: [{ id: 'page:1', label: 'Page 2' }] },
        { id: 'delete', label: 'Delete' },
      ],
    },
  });
  try {
    await wrapper.get('[aria-haspopup="menu"]').trigger('pointerenter');
    const submenu = wrapper.get('[data-context-submenu]');
    expect(submenu.findAll('button').map((button) => button.text())).toEqual(['Page 2']);
    expect(wrapper.get('[aria-haspopup="menu"]').attributes('aria-expanded')).toBe('true');
    expect(wrapper.text()).toContain('Delete');
    await submenu.get('button').trigger('click');
    expect(wrapper.emitted('select')).toEqual([['page:1']]);
  } finally {
    wrapper.unmount();
  }
});

it('uses the window host and viewport coordinates below the next system layer', () => {
  document.body.innerHTML =
    '<div data-window-host><div data-window-frame style="z-index: 12"><button>Entry</button></div></div>';
  const trigger = document.querySelector('button')!;
  vi.spyOn(trigger, 'getBoundingClientRect').mockReturnValue(new DOMRect(315, 240, 80, 32));
  const positions: (WindowContextMenuPosition | undefined)[] = [];
  trigger.oncontextmenu = (event) => positions.push(windowContextMenuPosition(event));
  trigger.dispatchEvent(new MouseEvent('contextmenu', { clientX: 354, clientY: 258 }));
  trigger.dispatchEvent(new MouseEvent('contextmenu'));
  expect(positions).toEqual([
    { x: 354, y: 258, trigger, portal: document.querySelector('[data-window-host]'), layer: 13 },
    { x: 315, y: 272, trigger, portal: document.querySelector('[data-window-host]'), layer: 13 },
  ]);
});

it.each(['outside', 'inactive'])('does not pull focus back across windows: %s', (reason) => {
  const trigger = document.createElement('button');
  const outside = document.createElement('button');
  document.body.append(trigger, outside);
  const refocus = vi.spyOn(trigger, 'focus');
  const wrapper = mount(ContextMenu, {
    attachTo: document.body,
    props: {
      entries: [{ id: 'edit', label: 'Edit' }],
      returnTarget: trigger,
      layer: 13,
      ownerActive: () => reason !== 'inactive',
    },
  });
  expect((wrapper.get('[role="menu"]').element as HTMLElement).style.zIndex).toBe('13');
  if (reason === 'outside') {
    outside.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    expect(wrapper.emitted('close')).toHaveLength(1);
  }
  wrapper.unmount();
  expect(refocus).not.toHaveBeenCalled();
});

it('keeps a live submenu with separate keyboard-accessible row actions', async () => {
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    callback(0);
    return 1;
  });
  const entries = [
    { id: 'pick', label: '打开文件' },
    {
      id: 'recent',
      label: '最近打开的文件',
      children: [
        {
          id: 'one',
          label: '第一份文档',
          sideAction: { id: 'remove:one', label: '移除第一份', icon: 'close' as const },
        },
        { id: 'two', label: '第二份文档' },
      ],
    },
  ];
  const wrapper = mount(ContextMenu, {
    attachTo: document.body,
    props: { entries, x: 100, y: 100 },
  });
  try {
    await wrapper.get('[data-menu-id="recent"]').trigger('click');
    await wrapper.vm.$nextTick();
    const opener = wrapper.get('[data-menu-id="one"]');
    const action = wrapper.get('[data-menu-side-action="remove:one"]');
    expect(document.activeElement).toBe(opener.element);
    expect(action.element.closest('button button')).toBeNull();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', cancelable: true }));
    expect(document.activeElement).toBe(action.element);
    const repeat = new KeyboardEvent('keydown', { key: 'Enter', repeat: true, cancelable: true });
    expect(document.dispatchEvent(repeat)).toBe(false);
    expect(wrapper.emitted('action')).toBeUndefined();
    await action.trigger('click');
    expect(wrapper.emitted('action')).toEqual([['remove:one']]);
    expect(wrapper.emitted('select')).toBeUndefined();
    expect(wrapper.emitted('close')).toBeUndefined();
    await wrapper.setProps({
      entries: [entries[0]!, { ...entries[1]!, children: [{ id: 'two', label: '第二份文档' }] }],
    });
    expect(wrapper.find('[data-menu-id="one"]').exists()).toBe(false);
    expect(wrapper.find('[data-context-submenu]').exists()).toBe(true);
    await wrapper.setProps({
      entries: [entries[0]!, { id: 'recent', label: '最近打开的文件', disabled: true }],
    });
    expect(wrapper.find('[data-context-submenu]').exists()).toBe(false);
    expect(wrapper.find('[role="menu"]').exists()).toBe(true);
  } finally {
    wrapper.unmount();
  }
});

it('puts the footer outside the scrolling entries and reveals keyboard targets inside only that list', async () => {
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    callback(0);
    return 1;
  });
  const wrapper = mount(ContextMenu, {
    attachTo: document.body,
    props: {
      x: 100,
      y: 100,
      entries: [
        {
          id: 'recent',
          label: '最近打开的文件',
          children: [
            ...Array.from({ length: 9 }, (_, i) => ({ id: 'record-' + i, label: '记录 ' + i })),
            { id: 'clear', label: '清除最近记录', footer: true },
          ],
        },
      ],
    },
  });
  try {
    await wrapper.get('[data-menu-id="recent"]').trigger('click');
    const list = wrapper.get<HTMLElement>('[data-context-submenu-list]').element;
    const footer = wrapper.get('[data-context-submenu-footer]').element;
    const last = wrapper.get<HTMLElement>('[data-menu-id="record-8"]').element;
    expect(list.querySelectorAll('button')).toHaveLength(9);
    expect(footer.querySelector('[data-menu-id="clear"]')).not.toBeNull();
    expect(list.querySelector('[data-menu-id="clear"]')).toBeNull();
    vi.spyOn(list, 'getBoundingClientRect').mockReturnValue({ top: 0, bottom: 45 } as DOMRect);
    vi.spyOn(last, 'getBoundingClientRect').mockReturnValue({ top: 80, bottom: 100 } as DOMRect);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', cancelable: true }));
    expect(document.activeElement).toBe(footer.querySelector('button'));
    expect(list.scrollTop).toBe(0);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', cancelable: true }));
    expect(document.activeElement).toBe(last);
    expect(list.scrollTop).toBe(55);
  } finally {
    wrapper.unmount();
  }
});
