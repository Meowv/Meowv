import { defineComponent, ref } from 'vue';
import { mount } from '@vue/test-utils';
import { afterEach, expect, it } from 'vitest';
import { usePopupDrag } from './usePopupDrag';

function pointer(type: string, x: number, y: number, id = 1): PointerEvent {
  const event = new PointerEvent(type, { clientX: x, clientY: y, bubbles: true, cancelable: true });
  Object.defineProperty(event, 'pointerId', { configurable: true, value: id });
  Object.defineProperty(event, 'isPrimary', { configurable: true, value: true });
  Object.defineProperty(event, 'button', { configurable: true, value: 0 });
  return event;
}

function createHarness(disabled = false) {
  return defineComponent({
    props: { disabled: { type: Boolean, default: disabled } },
    template:
      '<div ref="handle" data-handle @pointerdown="onPointerDown"><button data-button>x</button></div>',
    setup(props) {
      const handle = ref<HTMLElement | null>(null);
      const rect = ref({ x: 10, y: 20, width: 100, height: 50 });
      const drag = usePopupDrag({
        handle,
        getRect: () => ({ ...rect.value }),
        setRect: (next) => {
          rect.value = next;
        },
        viewport: { width: 800, height: 600 },
        ignoreSelector: 'button, [data-no-drag]',
        disabled: () => props.disabled,
      });
      return { rect, onPointerDown: drag.onPointerDown };
    },
  });
}

afterEach(() => {
  document.body.classList.remove('popup-dragging', 'window-dragging');
});

it('超过阈值后按增量移动并约束在视口内', async () => {
  const wrapper = mount(createHarness(), { attachTo: document.body });
  const handle = wrapper.find('[data-handle]').element as HTMLElement;

  handle.dispatchEvent(pointer('pointerdown', 50, 50));
  window.dispatchEvent(pointer('pointermove', 90, 100));
  await wrapper.vm.$nextTick();
  expect(wrapper.vm.rect).toEqual({ x: 50, y: 70, width: 100, height: 50 });

  window.dispatchEvent(pointer('pointermove', 2000, 2000));
  await wrapper.vm.$nextTick();
  expect(wrapper.vm.rect.x).toBe(692);
  expect(wrapper.vm.rect.y).toBe(542);
  expect(document.body.classList.contains('popup-dragging')).toBe(true);

  window.dispatchEvent(pointer('pointerup', 2000, 2000));
  expect(document.body.classList.contains('popup-dragging')).toBe(false);
  // 指针在标题栏外松开时，合成的 click 不能触发桌面最小化。
  const click = () =>
    document.body.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  expect(click()).toBe(false);
  expect(click()).toBe(true);
  wrapper.unmount();
});

it('小于阈值时只算点击，不移动位置', async () => {
  const wrapper = mount(createHarness(), { attachTo: document.body });
  const handle = wrapper.find('[data-handle]').element as HTMLElement;

  handle.dispatchEvent(pointer('pointerdown', 50, 50));
  window.dispatchEvent(pointer('pointermove', 52, 51));
  await wrapper.vm.$nextTick();
  expect(wrapper.vm.rect).toEqual({ x: 10, y: 20, width: 100, height: 50 });

  window.dispatchEvent(pointer('pointerup', 52, 51));
  wrapper.unmount();
});

it('忽略按钮且不响应禁用状态', async () => {
  const wrapper = mount(createHarness(), { attachTo: document.body });
  const button = wrapper.find('[data-button]').element as HTMLElement;

  button.dispatchEvent(pointer('pointerdown', 50, 50));
  window.dispatchEvent(pointer('pointermove', 90, 90));
  await wrapper.vm.$nextTick();
  expect(wrapper.vm.rect).toEqual({ x: 10, y: 20, width: 100, height: 50 });
  window.dispatchEvent(pointer('pointerup', 90, 90));
  wrapper.unmount();

  const disabled = mount(createHarness(true), { attachTo: document.body });
  const handle = disabled.find('[data-handle]').element as HTMLElement;
  handle.dispatchEvent(pointer('pointerdown', 50, 50));
  window.dispatchEvent(pointer('pointermove', 90, 90));
  await disabled.vm.$nextTick();
  expect(disabled.vm.rect).toEqual({ x: 10, y: 20, width: 100, height: 50 });
  disabled.unmount();
});
