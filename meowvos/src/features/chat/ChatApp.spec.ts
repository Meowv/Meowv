import { afterEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { reactive, ref } from 'vue';
import ChatApp from './ChatApp.vue';

const host = vi.hoisted(() => vi.fn());
vi.mock('./host', () => ({ useChatHost: host }));
vi.mock('@/features/account', () => ({
  useAuthStore: () => ({ isVerified: true, userId: 'abcd' }),
}));

const cleanups: (() => void)[] = [];
function renderRoom(width: number) {
  vi.spyOn(document, 'hasFocus').mockReturnValue(true);
  vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(width);
  const frame = document.createElement('div');
  frame.dataset.windowFrame = '';
  document.body.append(frame);
  const foreground = ref(true);
  const room = reactive({
    userId: 'abcd',
    phase: 'connected',
    items: [],
    draft: { content: '本地草稿', mentions: [] },
    people: [
      { id: 'abcd', nickname: '自己', avatarRevision: 0 },
      { id: '1234', nickname: '青禾', avatarRevision: 0 },
    ],
    unread: new Set(),
    reading: false,
    error: '',
    markRead: vi.fn(),
  });
  host.mockReturnValue({ session: room, locked: false });
  const wrapper = mount(ChatApp, {
    attachTo: frame,
    props: { visible: true, isForeground: () => foreground.value, login: vi.fn() },
  });
  const parentKey = vi.fn();
  window.addEventListener('keydown', parentKey);
  cleanups.push(() => {
    window.removeEventListener('keydown', parentKey);
    wrapper.unmount();
    frame.remove();
  });
  return { wrapper, room, foreground, frame, parentKey };
}
function escape(from: EventTarget, options?: KeyboardEventInit) {
  const event = new KeyboardEvent('keydown', {
    key: 'Escape',
    bubbles: true,
    cancelable: true,
    ...options,
  });
  from.dispatchEvent(event);
  return event;
}
afterEach(() => {
  cleanups.splice(0).forEach((cleanup) => cleanup());
  vi.restoreAllMocks();
});

describe('聊天窗口成员列表', () => {
  it.each([630, 631])('在 %ipx 仅关闭成员层并把焦点还给触发按钮', async (width) => {
    const { wrapper, frame, parentKey } = renderRoom(width);
    const trigger = wrapper.get('header button[aria-expanded]');
    await trigger.trigger('click');
    const close = wrapper.get('aside button[aria-label="关闭成员列表"]');
    expect(document.activeElement).toBe(close.element);
    expect(wrapper.get('main').element.hasAttribute('inert')).toBe(width <= 630);
    expect(trigger.attributes('aria-controls')).toBe(wrapper.get('aside').attributes('id'));

    expect(escape(frame).defaultPrevented).toBe(true);
    await flushPromises();
    expect(wrapper.find('aside').exists()).toBe(false);
    expect(wrapper.get('main').element.hasAttribute('inert')).toBe(false);
    expect(document.activeElement).toBe(trigger.element);
    expect(parentKey).not.toHaveBeenCalled();

    expect(escape(trigger.element).defaultPrevented).toBe(false);
    expect(parentKey).toHaveBeenCalledOnce();
  });

  it('先让输入区内的提及候选处理 Esc', async () => {
    const { wrapper, parentKey } = renderRoom(900);
    await wrapper.get('header button[aria-expanded]').trigger('click');
    const input = wrapper.get('textarea');
    input.element.focus();
    await input.setValue('@');
    expect(wrapper.find('.choices').exists()).toBe(true);
    expect(escape(input.element).defaultPrevented).toBe(true);
    await flushPromises();
    expect(wrapper.find('.choices').exists()).toBe(false);
    expect(wrapper.find('aside').exists()).toBe(true);
    expect(parentKey).not.toHaveBeenCalled();
  });

  it('小窗可点遮罩关闭；从列表提及后保留草稿并回到输入光标', async () => {
    const { wrapper } = renderRoom(480);
    const trigger = wrapper.get('header button[aria-expanded]');
    await trigger.trigger('click');
    await wrapper.get('.member-scrim').trigger('click');
    expect(document.activeElement).toBe(trigger.element);
    expect(wrapper.find('aside').exists()).toBe(false);
    expect(wrapper.get('textarea').element.value).toBe('本地草稿');

    const input = wrapper.get('textarea');
    input.element.setSelectionRange(input.element.value.length, input.element.value.length);
    await trigger.trigger('click');
    await wrapper.get('aside > button[title="提及 青禾"]').trigger('click');
    await flushPromises();
    expect(wrapper.find('aside').exists()).toBe(false);
    expect(input.element.value).toBe('本地草稿 @青禾 ');
    expect(document.activeElement).toBe(input.element);
    expect(input.element.selectionStart).toBe(input.element.value.length);
  });

  it('浮层不抢输入法、非前台操作，断开和重新连接不恢复旧成员层', async () => {
    const { wrapper, room, foreground, parentKey } = renderRoom(480);
    const trigger = wrapper.get('header button[aria-expanded]');
    await trigger.trigger('click');
    expect(escape(trigger.element, { isComposing: true }).defaultPrevented).toBe(false);
    expect(wrapper.find('aside').exists()).toBe(true);
    expect(parentKey).toHaveBeenCalledOnce();

    foreground.value = false;
    await flushPromises();
    expect(wrapper.find('aside').exists()).toBe(false);
    foreground.value = true;
    await flushPromises();
    await trigger.trigger('click');
    room.phase = 'stopped';
    await flushPromises();
    room.phase = 'connected';
    await flushPromises();
    expect(wrapper.find('aside').exists()).toBe(false);
    expect(wrapper.get('textarea').element.value).toBe('本地草稿');
  });
});
