import { beforeEach, afterEach, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { effectScope, isReactive, nextTick, ref, shallowRef } from 'vue';
import { meowvOSApi } from '@/core/api';
import type { ChatMessage, ChatMessagePage } from '@/core/api/types';
import { MemoryStorageAdapter } from '@/core/storage/storage';
import { ScopedStorage } from '@/core/storage/scopedStorage';
import { useAuthStore } from '@/features/account';
import { toastItems } from '@/shared/composables/useToast';
import { useChatHost, useDesktopChat } from './host';
import { createChat } from './session';
import { merge, moderate, quote, limit } from './timeline';
import { rebaseMentions, prepareMentions } from './chat-mentions';
import { markdownEnter } from './chat-markdown-input';

const clients = vi.hoisted(() => {
  class Hub {
    handlers = new Map<string, (event: unknown) => void>();
    invoke = vi.fn();
    stop = vi.fn(async () => {});
    close = () => {};
    onclose(fn: () => void) {
      this.close = fn;
    }
    on(name: string, fn: (event: unknown) => void) {
      this.handlers.set(name, fn);
    }
    async start() {}
    receive(item: unknown, name = 'message.created') {
      this.handlers.get(name)?.(item);
    }
  }
  return { Hub, hubs: [] as Hub[] };
});
vi.mock('@microsoft/signalr', () => ({
  HttpTransportType: { WebSockets: 1 },
  LogLevel: { None: 0 },
  HubConnectionBuilder: class {
    withUrl() {
      return this;
    }
    configureLogging() {
      return this;
    }
    build() {
      const hub = new clients.Hub();
      clients.hubs.push(hub);
      return hub;
    }
  },
}));

const api = meowvOSApi.chat;
const item = (id: string, userId = 'other'): ChatMessage => ({
  id,
  userId,
  clientMessageId: 'key-' + id,
  createdAt: '2026-12-01T00:00:00Z',
  content: '文本',
  nickname: '猫',
  avatarRevision: 0,
  deleted: false,
  revision: 0,
  reply: null,
  mentions: [],
});
const page = (...items: ChatMessage[]): ChatMessagePage => ({
  items,
  nextCursor: null,
  hasMore: false,
});
const latestHub = () => clients.hubs.at(-1)!;
beforeEach(() => {
  clients.hubs.length = 0;
  setActivePinia(createPinia());
  useAuthStore().status = 'authenticated';
  vi.spyOn(api, 'hub').mockReturnValue('https://example.test/');
  vi.spyOn(api, 'status').mockResolvedValue({
    onlineUsers: 1,
    serverTime: '',
    messageCleanupEnabled: false,
    retentionDays: 7,
    maxMessageChars: 500,
    maxMessageBytes: 2048,
  });
  vi.spyOn(api, 'participants').mockResolvedValue([
    { id: 'me', nickname: '猫', avatarRevision: 2 },
  ]);
  vi.spyOn(api, 'messages').mockResolvedValue(page(item('1')));
});
afterEach(() => {
  useChatHost().reset();
  vi.useRealTimers();
  vi.restoreAllMocks();
});
async function open(storage: ScopedStorage | null = null) {
  const host = useChatHost();
  const room = createChat('me', storage, host.notify);
  host.attach(room);
  expect(isReactive(host.session)).toBe(true);
  await vi.waitFor(() => expect(host.session?.phase).toBe('connected'));
  return room;
}

it('tracks only unread messages for this account, including same-name mentions and lock privacy', async () => {
  const host = useChatHost();
  const room = await open();
  expect(host.session?.people[0]?.avatarRevision).toBe(2);
  const mention = (id: string, userId: string) => ({
    ...item(id),
    content: '@猫',
    mentions: [{ nickname: '猫', userId, start: 0, length: 2 }],
  });
  const hub = latestHub();
  hub.receive(item('2', 'me'));
  hub.receive(mention('3', 'someone'));
  hub.receive(mention('3', 'me'));
  expect(host.unread).toBe(1);
  expect(toastItems.value[0]?.message).not.toContain('提到');
  hub.receive(mention('4', 'me'));
  expect(toastItems.value).toHaveLength(1);
  expect(toastItems.value[0]?.message).toContain('提到');
  host.setLocked(true);
  hub.receive(mention('5', 'me'));
  expect(host.unread).toBe(3);
  expect(toastItems.value).toHaveLength(0);
  host.setLocked(false);
  room.reading = true;
  room.atBottom = false;
  hub.receive(item('6'));
  expect(room.after).toBe(true);
  expect(room.hasNew).toBe(true);
  expect(room.items.at(-1)?.id).toBe('5');
  room.markRead();
  expect(host.unread).toBe(4);
  expect(toastItems.value).toHaveLength(0);
  vi.mocked(api.messages).mockResolvedValue(page(item('6')));
  await room.load('latest');
  room.markRead();
  expect(host.unread).toBe(0);
});
it('keeps read cursors local, rebuilds missing pages and discards revoked content', async () => {
  const backend = new MemoryStorageAdapter();
  const scope = (userId: string, serverOrigin = 'https://one.test') =>
    new ScopedStorage(backend, { userId, serverOrigin });
  const storage = scope('me');
  await storage.set('chat-read', '1');
  vi.mocked(api.messages)
    .mockResolvedValueOnce({ ...page(item('4')), nextCursor: '4', hasMore: true })
    .mockResolvedValueOnce(page(item('2', 'me'), item('3')));
  const room = await open(storage);
  expect(room.unread.size).toBe(2);
  latestHub().receive({ id: '3', revision: 1, permanent: false }, 'message.deleted');
  expect(room.unread.size).toBe(1);
  room.markRead();
  expect(await storage.get('chat-read')).toBe('1');
  room.reading = true;
  room.markRead();
  await vi.waitFor(async () => expect(await storage.get('chat-read')).toBe('4'));
  expect(await scope('someone').get('chat-read')).toBeNull();
  expect(await scope('me', 'https://two.test').get('chat-read')).toBeNull();
});
it('retries the same draft with the same id and ignores late history after an account change', async () => {
  const room = await open();
  const hub = latestHub();
  room.draft = { content: '保留', mentions: [] };
  hub.invoke
    .mockRejectedValueOnce(new Error('lost ack'))
    .mockImplementation(async (_, id) => ({ clientMessageId: id }));
  await room.send();
  expect(room.draft.content).toBe('保留');
  expect(room.failure).toBeTruthy();
  await room.send();
  expect(hub.invoke.mock.calls[0]?.[1]).toBe(hub.invoke.mock.calls[1]?.[1]);
  expect(room.draft.content).toBe('');
  let resolve!: (value: ChatMessagePage) => void;
  vi.mocked(api.messages).mockReturnValueOnce(
    new Promise((done) => {
      resolve = done;
    }),
  );
  const load = room.load('before');
  room.draft.content = '私有草稿';
  useAuthStore().sessionGeneration++;
  resolve(page(item('9')));
  await load;
  hub.receive(item('10'));
  expect(hub.stop).toHaveBeenCalledOnce();
  expect(room.items).toEqual([]);
  expect(room.draft.content).toBe('');
  expect(useChatHost().session).toBeUndefined();
});
it('reconnects with a fresh snapshot, then cancels retries on manual stop', async () => {
  const room = await open();
  vi.useFakeTimers();
  room.draft.content = '离线';
  latestHub().close();
  vi.mocked(api.messages).mockResolvedValue(page(item('2')));
  await vi.advanceTimersByTimeAsync(1000);
  expect(room.phase).toBe('connected');
  expect(room.unread.size).toBe(1);
  expect(room.draft.content).toBe('离线');
  latestHub().close();
  room.stop();
  await vi.advanceTimersByTimeAsync(15000);
  expect(clients.hubs).toHaveLength(2);
  expect(room.phase).toBe('stopped');
});
it('orders large decimal IDs and updates reply summaries through moderation', () => {
  const a = item('9007199254740992');
  const b = { ...item('9007199254740993'), reply: quote(a) };
  expect(merge([b], [a, a])).toEqual([a, b]);
  const deleted = moderate([a, b], { id: a.id, permanent: false, revision: 1 });
  expect(deleted[1]?.reply?.content).toBe('');
  const restored = moderate(deleted, { ...a, revision: 2 });
  expect(restored[1]?.reply?.content).toBe(a.content);
  expect(
    moderate(restored, { id: a.id, revision: 2, permanent: true })[0]?.reply?.unavailable,
  ).toBe(true);
  expect(
    merge(
      [],
      Array.from({ length: limit + 1 }, (_, i) => item(String(i + 1))),
    )[0]?.id,
  ).toBe('2');
});
it('preserves selected identity across edits and treats list, quote and code Enter as newlines', () => {
  const mention = { userId: 'u', nickname: '猫', start: 0, length: 2 };
  const text = '前 @猫';
  const shifted = rebaseMentions('@猫', text, [mention]);
  expect(prepareMentions(text, shifted).mentions).toEqual([{ userId: 'u', start: 2, length: 2 }]);
  expect(rebaseMentions(text, '前 @喵', shifted)).toEqual([]);
  const enter = (content: string) =>
    markdownEnter({ content, start: content.length, end: content.length, mentions: [] })?.content;
  expect(enter('1. 猫')).toBe('1. 猫\n2. ');
  expect(enter('> 引用')).toBe('> 引用\n> ');
  expect(enter('~~~\n代码')).toBe('~~~\n代码\n');
  expect(enter('文字')).toBeUndefined();
});
it('保留失败的分页方向，重试成功后清除提示', async () => {
  const room = await open();
  vi.mocked(api.messages)
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce(page(item('2')));
  expect(await room.load('latest')).toBe(false);
  expect(room.retryLoad?.direction).toBe('latest');
  expect(await room.load('latest')).toBe(true);
  expect(room.retryLoad).toBeUndefined();
  expect(room.error).toBe('');
});

function desktop(ready = true, storage: ScopedStorage | null = null) {
  const scope = effectScope();
  const scopeReady = ref(ready);
  const host = scope.run(() => useDesktopChat({ scopeReady, scopeStorage: shallowRef(storage) }))!;
  return { scope, scopeReady, host };
}
const profile = (id: string) => ({
  id,
  email: id + '@example.test',
  avatarRevision: 0,
  hasCustomAvatar: false,
});

it('未打开聊天窗口时，登录并完成账号初始化后接收实时提醒，退出时清理', async () => {
  const auth = useAuthStore();
  auth.status = 'guest';
  const { scope, scopeReady, host } = desktop(false);
  const openWindow = vi.fn();
  host.open = openWindow;
  await nextTick();
  expect(api.status).not.toHaveBeenCalled();
  auth.profile = profile('me');
  auth.status = 'authenticated';
  await nextTick();
  expect(api.status).not.toHaveBeenCalled();
  scopeReady.value = true;
  await vi.waitFor(() => expect(host.session?.phase).toBe('connected'));
  expect(host.unread).toBe(0);
  const hub = latestHub();
  hub.receive(item('2'));
  expect(host.unread).toBe(1);
  expect(toastItems.value[0]?.message).toContain('1 条未读');
  expect(openWindow).not.toHaveBeenCalled();
  toastItems.value[0]?.action?.run();
  expect(openWindow).toHaveBeenCalledOnce();
  expect(host.session?.target).toBe('2');
  expect(clients.hubs).toHaveLength(1);
  auth.clearSession();
  expect(hub.stop).toHaveBeenCalledOnce();
  expect(host.session).toBeUndefined();
  expect(toastItems.value).toHaveLength(0);
  hub.receive(item('3'));
  expect(host.unread).toBe(0);
  scope.stop();
});

it('刷新恢复登录后按本机游标同步，不弹历史提醒，离线恢复复用原会话', async () => {
  const auth = useAuthStore();
  auth.profile = profile('me');
  const storage = new ScopedStorage(new MemoryStorageAdapter(), {
    userId: 'me',
    serverOrigin: 'https://one.test',
  });
  await storage.set('chat-read', '1');
  vi.mocked(api.messages).mockResolvedValue(page(item('2')));
  const { scope, host } = desktop(true, storage);
  await vi.waitFor(() => expect(host.session?.phase).toBe('connected'));
  expect(host.unread).toBe(1);
  expect(toastItems.value).toHaveLength(0);
  const original = host.session;
  auth.status = 'offline';
  expect(latestHub().stop).toHaveBeenCalledOnce();
  auth.status = 'authenticated';
  await vi.waitFor(() => expect(host.session?.phase).toBe('connected'));
  expect(host.session).toBe(original);
  expect(clients.hubs).toHaveLength(2);
  scope.stop();
  expect(latestHub().stop).toHaveBeenCalledOnce();
  expect(host.session).toBeUndefined();
});

it('异步启动时切换账号或卸载桌面，不创建迟到的旧连接', async () => {
  const auth = useAuthStore();
  auth.profile = profile('first');
  const { scope, host } = desktop();
  auth.sessionGeneration++;
  auth.profile = profile('second');
  await vi.waitFor(() => expect(host.session?.phase).toBe('connected'));
  expect(api.hub).toHaveBeenCalledExactlyOnceWith('second');
  const oldHub = latestHub();
  auth.sessionGeneration++;
  auth.profile = profile('third');
  await vi.waitFor(() => expect(host.session?.phase).toBe('connected'));
  expect(host.session?.userId).toBe('third');
  expect(oldHub.stop).toHaveBeenCalledOnce();
  oldHub.receive(item('3'));
  expect(host.unread).toBe(0);
  scope.stop();
  desktop().scope.stop();
  await nextTick();
  expect(clients.hubs).toHaveLength(2);
});

it('counts only live incoming messages while reading at the bottom', async () => {
  const room = await open();
  room.reading = true;
  const hub = latestHub();
  hub.receive(item('101'));
  hub.receive(item('101'));
  hub.receive(item('102', 'me'));
  expect(room.liveArrivals).toBe(1);
  room.atBottom = false;
  hub.receive(item('103'));
  expect(room.liveArrivals).toBe(1);
});
