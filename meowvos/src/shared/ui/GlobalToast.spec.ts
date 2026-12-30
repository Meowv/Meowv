import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import GlobalToast from './GlobalToast.vue';
import { clearToasts, confirmToast, showToast } from '@/shared/composables/useToast';
import { ITEM_DISSOLVE } from '@/shared/composables/useItemDissolve';

beforeEach(() => clearToasts());

afterEach(() => {
  clearToasts();
  vi.useRealTimers();
  document.body.classList.remove('popup-dragging', 'window-dragging');
});

function pointer(type: string, x: number, y: number): PointerEvent {
  const event = new PointerEvent(type, { clientX: x, clientY: y, bubbles: true, cancelable: true });
  Object.defineProperty(event, 'pointerId', { configurable: true, value: 1 });
  Object.defineProperty(event, 'isPrimary', { configurable: true, value: true });
  Object.defineProperty(event, 'button', { configurable: true, value: 0 });
  return event;
}

it('renders queued toasts outside the mount root and runs their action', async () => {
  const run = vi.fn();
  showToast('同步失败', { kind: 'error', action: { label: '重试', run } });
  const wrapper = mount(GlobalToast, { attachTo: document.body });
  await flushPromises();

  const toast = document.querySelector('[role=alert]') as HTMLElement;
  expect(toast).not.toBeNull();
  expect(toast.textContent).toContain('同步失败');
  expect(toast.className).toContain('meowv-os-notification-glass');
  expect(toast.querySelectorAll('svg')).toHaveLength(1);
  expect(toast.querySelector('.toast__close svg')).not.toBeNull();

  const retry = Array.from(document.querySelectorAll('button')).find(
    (button) => button.textContent?.trim() === '重试',
  );
  retry?.click();
  expect(run).toHaveBeenCalledTimes(1);
  await flushPromises();
  expect(document.querySelector('[role=alert]')).toBeNull();

  wrapper.unmount();
});

it('提示队列可以拖动到新的位置', async () => {
  showToast('可拖动提示', { duration: 10000 });
  const wrapper = mount(GlobalToast, { attachTo: document.body });
  await flushPromises();

  const stack = document.querySelector('.toast-stack') as HTMLElement;
  const toast = document.querySelector('[role=status]') as HTMLElement;
  expect(stack).not.toBeNull();
  expect(toast).not.toBeNull();

  toast.dispatchEvent(pointer('pointerdown', 20, 20));
  window.dispatchEvent(pointer('pointermove', 70, 60));
  await flushPromises();
  expect(stack.style.left).toBe('50px');
  expect(stack.style.top).toBe('40px');

  window.dispatchEvent(pointer('pointerup', 70, 60));
  wrapper.unmount();
});

it('keeps the timer paused while focus moves between the action and close buttons', async () => {
  vi.useFakeTimers();
  showToast('同步失败', { duration: 100, action: { label: '重试', run: vi.fn() } });
  const wrapper = mount(GlobalToast, { attachTo: document.body });
  try {
    const toast = document.querySelector('.toast') as HTMLElement;
    const action = toast.querySelector<HTMLButtonElement>('.toast__action')!;
    const close = toast.querySelector<HTMLButtonElement>('.toast__close')!;

    vi.advanceTimersByTime(40);
    toast.dispatchEvent(new PointerEvent('pointerenter', { pointerType: 'mouse' }));
    action.focus();
    close.focus();
    toast.dispatchEvent(new PointerEvent('pointerleave', { pointerType: 'mouse' }));
    await vi.advanceTimersByTimeAsync(1000);
    expect(toast.isConnected).toBe(true);

    close.blur();
    await vi.advanceTimersByTimeAsync(59);
    expect(toast.isConnected).toBe(true);
    await vi.advanceTimersByTimeAsync(1);
    expect(toast.isConnected).toBe(false);
  } finally {
    wrapper.unmount();
  }
});

it('ignores touch entry for timing and closes a toast with the close button', async () => {
  vi.useFakeTimers();
  showToast('第一条', { duration: 100 });
  showToast('第二条');
  const wrapper = mount(GlobalToast, { attachTo: document.body });
  try {
    const [first, second] = document.querySelectorAll<HTMLElement>('.toast');
    first?.dispatchEvent(new PointerEvent('pointerenter', { pointerType: 'touch' }));
    await vi.advanceTimersByTimeAsync(100);
    expect(first?.isConnected).toBe(false);
    expect(second?.isConnected).toBe(true);
    second?.querySelector<HTMLButtonElement>('.toast__close')?.click();
    await flushPromises();
    expect(second?.isConnected).toBe(false);
  } finally {
    wrapper.unmount();
  }
});

it('plays item dissolve on the toast card when closed with the close button', async () => {
  const snapshot = {};
  const capture = vi.fn(() => snapshot);
  const playCaptured = vi.fn();
  const id = showToast('关闭提示');
  const wrapper = mount(GlobalToast, {
    attachTo: document.body,
    global: { provide: { [ITEM_DISSOLVE]: { capture, playCaptured } } },
  });
  try {
    await flushPromises();
    const toast = document.querySelector<HTMLElement>('.toast')!;
    toast.querySelector<HTMLButtonElement>('.toast__close')!.click();
    expect(capture).toHaveBeenCalledWith(toast);
    expect(playCaptured).toHaveBeenCalledExactlyOnceWith(`toast:${id}`, snapshot);
    await flushPromises();
    expect(document.querySelector('.toast')).toBeNull();
  } finally {
    wrapper.unmount();
  }
});

it('确认提示只有点动作按钮才返回 true，并排在已有提示之前', async () => {
  showToast('同步失败', { kind: 'error' });
  const result = confirmToast({
    message: '退出后将切换到访客桌面。',
    confirmLabel: '退出登录',
    key: 'confirm:sign-out',
  });
  const wrapper = mount(GlobalToast, { attachTo: document.body });
  await flushPromises();

  const [confirm] = document.querySelectorAll<HTMLElement>('.toast');
  expect(confirm?.textContent).toContain('退出后将切换到访客桌面。');
  const action = confirm?.querySelector<HTMLButtonElement>('.toast__action');
  expect(action?.textContent?.trim()).toBe('退出登录');

  action?.click();
  await expect(result).resolves.toBe(true);
  await flushPromises();
  expect(confirm?.isConnected).toBe(false);
  wrapper.unmount();
});

it('新的确认提示替换旧的，旧请求按取消处理', async () => {
  const first = confirmToast({ message: '第一条', confirmLabel: '删除', key: 'confirm:test' });
  const second = confirmToast({ message: '第二条', confirmLabel: '删除', key: 'confirm:test' });
  const wrapper = mount(GlobalToast, { attachTo: document.body });
  await flushPromises();

  expect(document.querySelectorAll('.toast')).toHaveLength(1);
  expect(document.body.textContent).toContain('第二条');
  await expect(first).resolves.toBe(false);

  clearToasts();
  await expect(second).resolves.toBe(false);
  wrapper.unmount();
});

it('不同操作的确认提示同时保留，各自独立确认', async () => {
  const importResult = confirmToast({
    message: '共 29 项，分布在 2 页',
    confirmLabel: '应用',
    key: 'confirm:import',
  });
  const signOut = confirmToast({
    message: '退出后将切换到访客桌面。',
    confirmLabel: '退出登录',
    key: 'confirm:sign-out',
  });
  const wrapper = mount(GlobalToast, { attachTo: document.body });
  await flushPromises();

  expect(document.querySelectorAll('.toast')).toHaveLength(2);
  expect(document.body.textContent).toContain('共 29 项，分布在 2 页');
  expect(document.body.textContent).toContain('退出后将切换到访客桌面。');
  const actions = [...document.querySelectorAll<HTMLButtonElement>('.toast__action')];
  expect(actions.map((button) => button.textContent?.trim())).toEqual(['退出登录', '应用']);

  actions[1]?.click();
  await expect(importResult).resolves.toBe(true);
  await flushPromises();
  expect(document.querySelectorAll('.toast')).toHaveLength(1);
  expect(document.body.textContent).toContain('退出后将切换到访客桌面。');

  clearToasts();
  await expect(signOut).resolves.toBe(false);
  wrapper.unmount();
});
