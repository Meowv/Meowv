import { afterEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { reactive, ref } from 'vue';
import { meowvOSApi } from '@/core/api';
import type { ChatMessage } from '@/core/api/types';
import { toastItems } from '@/shared/composables/useToast';
import ChatApp from './ChatApp.vue';

const host = vi.hoisted(() => vi.fn());
vi.mock('./host', () => ({ useChatHost: host }));
const authStore = vi.hoisted(() =>
  vi.fn(() => ({ isVerified: true, userId: 'abcd' as string | null })),
);
vi.mock('@/features/account', () => ({ useAuthStore: authStore }));

const cleanups: (() => void)[] = [];
function renderRoom(width: number, items: ChatMessage[] = [], avatar = new Blob()) {
  vi.spyOn(meowvOSApi.chat, 'avatar').mockResolvedValue(avatar);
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
    expect(wrapper.get('aside').attributes('data-sidebar-motion')).toBe(
      width <= 630 ? 'drawer' : 'inline',
    );
    expect(wrapper.get('aside').element.nextElementSibling).toBe(wrapper.get('main').element);
    expect(wrapper.find('aside button[aria-label="关闭成员列表"]').exists()).toBe(false);
    expect(document.activeElement).toBe(wrapper.get('aside button[title="提及 青禾"]').element);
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

  it('只有自己在线时焦点进入成员栏，可用顶栏按钮收起', async () => {
    const { wrapper, room } = renderRoom(480);
    room.people.splice(1);
    const trigger = wrapper.get('header button[aria-expanded]');
    await trigger.trigger('click');
    expect(document.activeElement).toBe(wrapper.get('aside').element);
    await trigger.trigger('click');
    expect(wrapper.find('aside').exists()).toBe(false);
    expect(document.activeElement).toBe(trigger.element);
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

describe('写作轨道和排版', () => {
  it('常态用一行输入，列表语境才给换行提示；发送错误保留原稿和说明关联', async () => {
    const { wrapper, room } = renderRoom(480);
    const input = wrapper.get('textarea');
    input.element.focus();
    expect(input.attributes('rows')).toBe('1');
    expect(wrapper.find('.help').exists()).toBe(false);
    await input.setValue('- 第一项');
    expect(wrapper.get('.help').text()).toContain('Enter 换行');
    expect(input.attributes('aria-describedby')).toBe(wrapper.get('.help').attributes('id'));
    Object.assign(room, { failure: '发送失败，草稿已保留' });
    await flushPromises();
    expect(wrapper.get('.help[role="alert"]').text()).toBe('发送失败，草稿已保留');
    expect(room.draft.content).toBe('- 第一项');
  });
  it('本人和其他成员的零版本头像均可显示，消息与成员列表共用图片', async () => {
    const sample: ChatMessage = {
      id: '1',
      clientMessageId: 'foo',
      userId: 'abcd',
      nickname: '自己',
      avatarRevision: 0,
      content: '测试文字',
      createdAt: '2026-12-17T08:00:00Z',
      deleted: false,
      revision: 1,
      reply: null,
      mentions: [],
    };
    vi.stubGlobal('URL', { createObjectURL: () => 'blob:linked', revokeObjectURL: vi.fn() });
    cleanups.push(() => vi.unstubAllGlobals());
    const { wrapper } = renderRoom(900, [sample], new Blob([], { type: 'image/jpeg' }));
    await wrapper.get('header button[aria-expanded]').trigger('click');
    await flushPromises();
    expect(wrapper.find('article.self .byline').exists()).toBe(false);
    expect(wrapper.get('article.self img.avatar').attributes('src')).toBe('blob:linked');
    expect(wrapper.findAll('aside img.avatar')).toHaveLength(3);
    expect(meowvOSApi.chat.avatar).toHaveBeenCalledTimes(3);
  });

  it('只在同一作者短时间连续消息中合并视觉头像，引用、已撤回及动作语义不合并', () => {
    const sample: ChatMessage = {
      id: '1',
      clientMessageId: 'foo',
      userId: '1234',
      nickname: '青禾',
      avatarRevision: 0,
      content: '测试文字',
      createdAt: '2026-12-17T08:00:00Z',
      deleted: false,
      revision: 1,
      reply: null,
      mentions: [],
    };
    const { wrapper } = renderRoom(900, [
      sample,
      { ...sample, id: '2', createdAt: '2026-12-17T08:01:00Z' },
      { ...sample, id: '3', createdAt: '2026-12-17T08:08:00Z' },
      { ...sample, id: '4', createdAt: '2026-12-17T08:09:00Z', deleted: true },
      { ...sample, id: '5', createdAt: '2026-12-17T08:10:00Z' },
    ]);
    expect(
      wrapper.findAll('article.grouped').map((item) => item.attributes('data-message')),
    ).toEqual(['2']);
    expect(wrapper.findAll('article button[aria-label="回复 青禾"]')).toHaveLength(4);
    expect(wrapper.findAll('article time[datetime]')).toHaveLength(5);
    expect(wrapper.findAll('.separator')).toHaveLength(2);
    expect(wrapper.find('article.grouped .byline').exists()).toBe(false);
  });
});

it('消息加载提示可独立关闭，保留输入草稿', async () => {
  const { wrapper, room } = renderRoom(600);
  room.unread.add('new');
  room.atBottom = false;
  room.error = '消息加载失败';
  await flushPromises();
  expect(wrapper.get('[role="log"]').attributes('aria-live')).toBe('off');
  expect(wrapper.get('.latest').text()).toBe('1 条未读消息');
  expect(wrapper.get('[role="alert"]').text()).toBe(room.error);
  await wrapper.get('button[aria-label="关闭消息加载提示"]').trigger('click');
  expect(room.error).toBe('');
  expect(room.draft.content).toBe('本地草稿');
});

it('默认收起在线成员，宽窗提及后保持展开，断线后可重连', async () => {
  const { wrapper, room } = renderRoom(900);
  expect(wrapper.find('aside').exists()).toBe(false);
  expect(wrapper.text()).not.toContain('断开连接');
  await wrapper.get('header button[aria-expanded]').trigger('click');
  await wrapper.get('aside button[title="提及 青禾"]').trigger('click');
  await flushPromises();
  expect(wrapper.get('textarea').element.value).toContain('@青禾');
  expect(wrapper.find('aside').exists()).toBe(true);
  const connect = vi.fn();
  Object.assign(room, { phase: 'disconnected', connect });
  await flushPromises();
  expect(wrapper.find('aside').exists()).toBe(false);
  await wrapper.get('button.retry').trigger('click');
  expect(connect).toHaveBeenCalledOnce();
});
it('双击正文回复，复制正文与编号相互独立，跨日单独分组', async () => {
  const message: ChatMessage = {
    id: '1',
    clientMessageId: 'c',
    userId: '1234',
    nickname: '青禾',
    content: '今天好',
    avatarRevision: 0,
    createdAt: '2026-12-17T23:59:00',
    deleted: false,
    revision: 1,
    reply: null,
    mentions: [],
  };
  const { wrapper } = renderRoom(480, [
    message,
    { ...message, id: '2', createdAt: '2026-12-18T00:01:00' },
  ]);
  expect(wrapper.findAll('.separator')).toHaveLength(2);
  expect(wrapper.find('article.grouped').exists()).toBe(false);
  await wrapper.get('.text').trigger('dblclick');
  expect(wrapper.get('.reply').text()).toContain('今天好');
  expect(document.activeElement).toBe(wrapper.get('textarea').element);
  const writeText = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal('navigator', { clipboard: { writeText } });
  cleanups.push(() => vi.unstubAllGlobals());
  await wrapper.get('[aria-label="复制消息"]').trigger('click');
  const idButton = wrapper.get('.message-id');
  expect(idButton.attributes('title')).toBeUndefined();
  expect(idButton.attributes('aria-label')).toBeUndefined();
  const toastsBefore = toastItems.value.length;
  await idButton.trigger('click');
  expect(toastItems.value.length).toBe(toastsBefore);
  expect(writeText.mock.calls).toEqual([['今天好'], ['1']]);
});

it('游客可从欢迎页登录，离线账号仅重试验证，恢复后显示连接状态', async () => {
  const auth = reactive({
    isVerified: false,
    userId: null as string | null,
    refreshProfile: vi.fn(),
  });
  authStore.mockReturnValueOnce(auth);
  host.mockReturnValue({ locked: false });
  const login = vi.fn();
  const wrapper = mount(ChatApp, { props: { visible: true, login } });
  cleanups.push(() => wrapper.unmount());
  const join = wrapper.get('.welcome button');
  expect(join.text()).toBe('登录并加入');
  await join.trigger('click');
  expect(login).toHaveBeenCalledOnce();
  auth.userId = 'abcd';
  await flushPromises();
  expect(wrapper.find('.welcome').exists()).toBe(false);
  await wrapper.get('.chat-gate button').trigger('click');
  expect(auth.refreshProfile).toHaveBeenCalledOnce();
  auth.isVerified = true;
  await flushPromises();
  expect(wrapper.get('.chat-gate').attributes('data-kind')).toBe('loading');
});
