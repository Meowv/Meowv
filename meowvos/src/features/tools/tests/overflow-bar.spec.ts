import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { nextTick, reactive, ref } from 'vue';
import ToolOverflowBar, { type ToolBarOption } from '../components/ToolOverflowBar.vue';

type ObserverInstance = {
  cb: () => void;
  disconnect: ReturnType<typeof vi.fn>;
};

let observers: ObserverInstance[] = [];
let navWidth = 800;
let rectSpy: ReturnType<typeof vi.spyOn>;

function fireResize() {
  for (const observer of observers) observer.cb();
}

beforeEach(() => {
  observers = [];
  navWidth = 800;
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(cb: () => void) {
        const instance: ObserverInstance = { cb, disconnect: vi.fn() };
        observers.push(instance);
      }
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  rectSpy = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
    this: HTMLElement,
  ) {
    let width = 0;
    if (this.hasAttribute('data-overflow-option')) width = 80;
    else if (this.closest('.tool-overflow-more')) width = 70;
    else if (this.hasAttribute('data-right')) width = 90;
    // 弹性占位元素在布局很宽时可能占到 500px，测量可用空间时必须忽略它。
    else if (this.hasAttribute('data-toolbar-spacer')) width = 500;
    return { width, height: 30, left: 0, top: 0, right: width, bottom: 30 } as DOMRect;
  });
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', {
    configurable: true,
    get(this: HTMLElement) {
      return this.tagName === 'NAV' ? navWidth : 0;
    },
  });
});

afterEach(() => {
  delete (HTMLElement.prototype as { clientWidth?: number }).clientWidth;
  rectSpy.mockRestore();
  vi.unstubAllGlobals();
  document.body.innerHTML = '';
});

function makeItems(runs: Array<() => void>): ToolBarOption[] {
  const labels = ['选项一', '选项二', '选项三', '选项四'];
  const icons: ToolBarOption['icon'][] = ['crop', 'resize', 'compress', 'pdf'];
  return labels.map((label, i) => ({
    id: `id-${i}`,
    label,
    menuLabel: `分组 · ${label}`,
    icon: icons[i]!,
    action: [`id-${i}`, label, runs[i]!, true],
    pressed: i === 2,
  }));
}

it('lists options inline by default and only shows More with icons for overflowing items', async () => {
  const runs = [vi.fn(), vi.fn(), vi.fn(), vi.fn()];
  const items = reactive(makeItems(runs));
  const activeId = ref<string>('id-2');
  const wrapper = mount(
    {
      components: { ToolOverflowBar },
      setup: () => ({ items, activeId }),
      template:
        '<nav class="bar" style="gap: 10px"><ToolOverflowBar :items="items" :active-id="activeId" /><span data-toolbar-spacer style="flex:1" /><button data-right>导出</button></nav>',
    },
    { attachTo: document.body },
  );
  (wrapper.find('.tool-overflow-bar').element as HTMLElement).style.gap = '10px';
  fireResize();
  await nextTick();

  const overflowedBtns = () => wrapper.findAll('[data-overflow-option].is-overflowed');
  const moreWrap = () => wrapper.find('.tool-overflow-more');

  // 宽度充足：4 项全部平铺，“更多”隐藏。
  expect(overflowedBtns()).toHaveLength(0);
  expect(moreWrap().classes()).toContain('is-overflowed');
  expect(wrapper.findAll('[data-overflow-option] svg').length).toBe(4);
  expect(wrapper.get('[data-overflow-option][aria-pressed="true"]').text()).toBe('选项三');

  // 收窄窗口：前 2 项保留平铺，后 2 项进入“更多”（activeId=id-2 在溢出项里）。
  navWidth = 380;
  fireResize();
  await nextTick();
  expect(overflowedBtns()).toHaveLength(2);
  expect(moreWrap().classes()).not.toContain('is-overflowed');

  const moreButton = moreWrap().get('button');
  // 当前选中项（id-2）在“更多”里：按钮直接显示该项名称、图标和选中高亮，关掉菜单也能看出当前模式。
  expect(moreButton.text()).toBe('选项三');
  expect(moreButton.attributes('aria-pressed')).toBe('true');
  expect(moreButton.attributes('title')).toContain('选项三');
  expect(moreButton.findAll('svg').length).toBe(2);
  expect(moreButton.attributes('aria-expanded')).toBe('false');
  await moreButton.trigger('click');
  await flushPromises();

  const menu = document.querySelector('[role="menu"]')!;
  expect(menu).not.toBeNull();
  const menuItems = [...menu.querySelectorAll<HTMLButtonElement>('button')];
  expect(menuItems.map((el) => el.textContent?.trim())).toEqual(['选项三', '选项四']);
  expect(menuItems.every((el) => !!el.querySelector('svg'))).toBe(true);
  expect(menuItems[0]!.getAttribute('aria-checked')).toBe('true');

  // 点击溢出菜单项执行对应操作并关闭菜单。
  menuItems[1]!.click();
  await flushPromises();
  expect(runs[3]).toHaveBeenCalledTimes(1);
  expect(document.querySelector('[role="menu"]')).toBeNull();

  // 若改为选中平铺区里的项，则“更多”恢复默认文字且不带选中高亮。
  items[2]!.pressed = false;
  items[0]!.pressed = true;
  activeId.value = 'id-0';
  await nextTick();
  expect(moreWrap().get('button').text()).toBe('更多');
  expect(moreWrap().get('button').attributes('aria-pressed')).toBeUndefined();

  // 重新拉宽：溢出项恢复平铺，“更多”再次隐藏。
  navWidth = 800;
  fireResize();
  await nextTick();
  expect(overflowedBtns()).toHaveLength(0);
  expect(moreWrap().classes()).toContain('is-overflowed');

  wrapper.unmount();
});
