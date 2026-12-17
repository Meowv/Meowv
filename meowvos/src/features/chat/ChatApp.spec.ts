import { afterEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { reactive, ref } from 'vue';
import type { ChatMessage } from '@/core/api/types';
import ChatApp from './ChatApp.vue';

const host = vi.hoisted(() => vi.fn());
vi.mock('./host', () => ({ useChatHost: host }));
vi.mock('@/features/account', () => ({
  useAuthStore: () => ({ isVerified: true, userId: 'abcd' }),
}));

const cleanups: (() => void)[] = [];
function renderRoom(width: number, items: ChatMessage[] = []) {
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
    items,
    draft: { content: '本地草稿', mentions: [] },
    people: [
      { id: 'abcd', nickname: '自己', avatarRevision: 0 },
      { id: '1234', nickname: '青禾', avatarRevision: 0 },
      { id: '4321', nickname: '檐下', avatarRevision: 0 },
    ],
    unread: new Set(),
    reading: false,
    atBottom: false,
    error: '',
    markRead: vi.fn(),
    send: vi.fn(),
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

describe('提及和回复', () => {
  function key(input: HTMLTextAreaElement, k: string, opts?: KeyboardEventInit) {
    const event = new KeyboardEvent('keydown', {
      key: k,
      bubbles: true,
      cancelable: true,
      ...opts,
    });
    input.dispatchEvent(event);
    return event;
  }
  it('在消息区域展示有可访问名称的候选，选择期间不遮挡“回到最新”', async () => {
    const { wrapper, room } = renderRoom(480);
    const input = wrapper.get('textarea');
    input.element.focus();
    expect(wrapper.find('.latest').exists()).toBe(true);
    await input.setValue('@');
    const list = wrapper.get('.timeline [role="listbox"]');
    expect(list.attributes('aria-label')).toBe('提及成员候选');
    expect(wrapper.find('.feed [role="listbox"]').exists()).toBe(false);
    expect(wrapper.find('.latest').exists()).toBe(false);
    expect(input.attributes('aria-controls')).toBe(list.attributes('id'));
    expect(input.attributes('aria-activedescendant')).toBe(
      list.get('[aria-selected="true"]').attributes('id'),
    );

    expect(key(input.element, 'ArrowDown').defaultPrevented).toBe(true);
    await flushPromises();
    expect(list.get('[aria-selected="true"]').text()).toContain('檐下');
    expect(key(input.element, 'Enter').defaultPrevented).toBe(true);
    await flushPromises();
    expect(room.send).not.toHaveBeenCalled();
    expect(input.element.value).toBe('@檐下 ');
    expect(wrapper.find('[role="listbox"]').exists()).toBe(false);
    expect(input.attributes('aria-activedescendant')).toBeUndefined();
    expect(wrapper.find('.latest').exists()).toBe(true);
  });

  it('Shift+Tab 可以离开候选而不提及；正在组成文字时 Enter 不发送', async () => {
    const { wrapper, room } = renderRoom(480);
    const input = wrapper.get('textarea');
    input.element.focus();
    await input.setValue('@');
    expect(wrapper.find('[role="listbox"]').exists()).toBe(true);
    expect(key(input.element, 'Tab', { shiftKey: true }).defaultPrevented).toBe(false);
    await flushPromises();
    expect(wrapper.find('[role="listbox"]').exists()).toBe(false);
    expect(input.element.value).toBe('@');
    await input.trigger('compositionstart');
    expect(key(input.element, 'Enter', { isComposing: true }).defaultPrevented).toBe(false);
    expect(room.send).not.toHaveBeenCalled();
  });

  it('回复可按发件人区分，取消回复后焦点与草稿仍在', async () => {
    const message: ChatMessage = {
      id: '1',
      clientMessageId: 'foo',
      userId: '1234',
      nickname: '青禾',
      avatarRevision: 0,
      content: '要回复哪条消息？',
      createdAt: '2026-12-17T08:00:00Z',
      deleted: false,
      revision: 1,
      reply: null,
      mentions: [],
    };
    const { wrapper } = renderRoom(480, [message]);
    const reply = wrapper.get('button[aria-label="回复 青禾"]');
    await reply.trigger('click');
    const input = wrapper.get('textarea');
    expect(document.activeElement).toBe(input.element);
    const cancel = wrapper.get('button[aria-label="取消回复"]');
    expect(wrapper.get('.reply').text()).toContain('青禾');
    (cancel.element as HTMLButtonElement).focus();
    await cancel.trigger('click');
    expect(wrapper.find('.reply').exists()).toBe(false);
    expect(input.element.value).toBe('本地草稿');
    expect(document.activeElement).toBe(input.element);
  });
});
