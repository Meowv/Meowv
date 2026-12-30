import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, expect, it } from 'vitest';
import MeowvOSModal from './MeowvOSModal.vue';

function pointer(type: string, x: number, y: number): PointerEvent {
  const event = new PointerEvent(type, { clientX: x, clientY: y, bubbles: true, cancelable: true });
  Object.defineProperty(event, 'pointerId', { configurable: true, value: 1 });
  Object.defineProperty(event, 'isPrimary', { configurable: true, value: true });
  Object.defineProperty(event, 'button', { configurable: true, value: 0 });
  return event;
}

afterEach(() => {
  document.body.classList.remove('popup-dragging', 'window-dragging');
});

it('标题栏拖动会更新面板的 fixed 位置', async () => {
  const wrapper = mount(MeowvOSModal, {
    attachTo: document.body,
    props: { title: '对话框', closeLabel: '关闭' },
    slots: { default: '<p>内容</p>' },
  });
  await flushPromises();

  const panel = document.querySelector('.meowv-os-modal-panel') as HTMLElement;
  const header = document.querySelector('[data-popup-drag-handle]') as HTMLElement;
  expect(panel).not.toBeNull();
  expect(header).not.toBeNull();

  header.dispatchEvent(pointer('pointerdown', 10, 10));
  window.dispatchEvent(pointer('pointermove', 60, 40));
  await flushPromises();
  expect(panel.style.left).toBe('50px');
  expect(panel.style.top).toBe('30px');
  expect(panel.style.position).toBe('fixed');

  window.dispatchEvent(pointer('pointerup', 60, 40));
  wrapper.unmount();
});

it('标题栏左侧空白可以拖动，关闭按钮不会触发拖动', async () => {
  const wrapper = mount(MeowvOSModal, {
    attachTo: document.body,
    props: { title: '对话框', closeLabel: '关闭' },
    slots: { default: '<p>内容</p>' },
  });
  await flushPromises();

  const panel = document.querySelector('.meowv-os-modal-panel') as HTMLElement;
  const closeButton = document.querySelector('[data-meowv-os-modal-close]') as HTMLElement;
  const lights = closeButton.parentElement as HTMLElement;

  lights.dispatchEvent(pointer('pointerdown', 10, 10));
  window.dispatchEvent(pointer('pointermove', 60, 40));
  await flushPromises();
  expect(panel.style.left).toBe('50px');
  expect(panel.style.top).toBe('30px');
  window.dispatchEvent(pointer('pointerup', 60, 40));

  const leftBefore = panel.style.left;
  closeButton.dispatchEvent(pointer('pointerdown', 10, 10));
  window.dispatchEvent(pointer('pointermove', 60, 40));
  await flushPromises();
  expect(panel.style.left).toBe(leftBefore);
  window.dispatchEvent(pointer('pointerup', 60, 40));

  wrapper.unmount();
});

it('标题栏绿灯切换最大化后还能还原', async () => {
  const wrapper = mount(MeowvOSModal, {
    attachTo: document.body,
    props: { title: '对话框', closeLabel: '关闭' },
    slots: { default: '<p>内容</p>' },
  });
  await flushPromises();

  const panel = document.querySelector('.meowv-os-modal-panel') as HTMLElement;
  const maximize = document.querySelector('[data-meowv-os-modal-maximize]') as HTMLElement;
  expect(maximize).not.toBeNull();

  maximize.click();
  await flushPromises();
  expect(panel.dataset.meowvOsModalMaximized).toBe('');
  expect(panel.style.width).toBe('100vw');
  Object.defineProperties(panel, {
    offsetWidth: { value: window.innerWidth, configurable: true },
    offsetHeight: { value: window.innerHeight, configurable: true },
  });
  window.dispatchEvent(new Event('resize'));
  await flushPromises();
  expect(panel.style.left).toBe('0px');
  expect(panel.style.top).toBe('0px');

  maximize.click();
  await flushPromises();
  expect(panel.dataset.meowvOsModalMaximized).toBeUndefined();
  expect(panel.style.width).not.toBe('100vw');

  wrapper.unmount();
});

it('标题栏打勾按钮触发确认且禁用时不提交', async () => {
  const wrapper = mount(MeowvOSModal, {
    attachTo: document.body,
    props: { title: '添加链接', closeLabel: '关闭', confirmLabel: '添加' },
    slots: { default: '<p>内容</p>' },
  });
  await flushPromises();

  const confirm = document.querySelector('[data-meowv-os-modal-confirm]') as HTMLButtonElement;
  expect(confirm).not.toBeNull();
  confirm.click();
  await flushPromises();
  expect(wrapper.emitted('confirm')).toHaveLength(1);

  await wrapper.setProps({ confirmDisabled: true });
  expect(confirm.disabled).toBe(true);
  confirm.click();
  await flushPromises();
  expect(wrapper.emitted('confirm')).toHaveLength(1);

  wrapper.unmount();
});
