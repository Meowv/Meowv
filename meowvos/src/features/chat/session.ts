import { reactive } from 'vue';
import { HubConnectionBuilder, HttpTransportType, LogLevel } from '@microsoft/signalr';
import { meowvOSApi, ApiError } from '@/core/api';
import type {
  ChatAck,
  ChatMessage,
  ChatDeleted,
  ChatParticipant,
  ChatStatus,
  ChatReply,
} from '@/core/api/types';
import type { ScopedStorage } from '@/core/storage/scopedStorage';
import { defaultT as t } from '@/i18n';
import { showToast } from '@/shared/composables/useToast';
import { parseChatMarkdown } from './chat-markdown';
import type { ChatDraft } from './chat-markdown-input';
import { prepareMentions } from './chat-mentions';
import { compare, limit, merge, moderate } from './timeline';

type Phase =
  'connecting' | 'connected' | 'reconnecting' | 'disconnected' | 'stopped' | 'unavailable';
type Event =
  | { kind: 'create'; message: ChatMessage }
  | { kind: 'moderate'; message: ChatMessage | ChatDeleted };
export type ChatSession = ReturnType<typeof createChat>;
const api = meowvOSApi.chat;

export function createChat(
  userId: string,
  storage: ScopedStorage | null,
  notify: (id: string, mentioned: boolean) => void,
) {
  const state = reactive({
    userId,
    phase: 'connecting' as Phase,
    people: [] as ChatParticipant[],
    status: undefined as ChatStatus | undefined,
    items: [] as ChatMessage[],
    unread: new Set<string>(),
    target: '',
    anchor: '',
    restoreAnchor: false,
    before: false,
    after: false,
    hasNew: false,
    liveArrivals: 0,
    atBottom: true,
    reading: false,
    loading: false,
    error: '',
    retryLoad: undefined as
      { direction: 'before' | 'after' | 'latest' | 'context'; id?: string } | undefined,
    draft: { content: '', mentions: [] } as ChatDraft,
    reply: null as ChatReply | null,
    sending: false,
    failure: '',
    connect,
    stop,
    dispose,
    send,
    load,
    markRead,
  });
  let connection: ReturnType<HubConnectionBuilder['build']> | undefined;
  let request = new AbortController();
  let pending: Event[] | null = null;
  let baseline: string | undefined;
  let latest = '',
    read = '',
    retryId = '',
    retryKey = '';
  let timer: number | undefined;
  let reconnectTimer: number | undefined;
  let attempts = 0;
  let disposed = false;
  let write = Promise.resolve();
  let peopleVersion = 0;
  const cursor = 'chat-read';
  function markRead() {
    if (
      !state.reading ||
      !state.atBottom ||
      state.after ||
      !latest ||
      state.loading ||
      state.target ||
      state.phase !== 'connected'
    )
      return;
    state.unread.clear();
    state.hasNew = false;
    if (compare(latest, read) <= 0) return;
    const next = (read = latest);
    if (storage)
      write = write
        .then(async () => {
          if (disposed) return;
          const saved = await storage.get(cursor);
          if (!disposed && (!saved || !/^[1-9]\d{0,18}$/.test(saved) || compare(next, saved) > 0))
            await storage.set(cursor, next);
        })
        .catch(() => {
          if (!request.signal.aborted) showToast(t('chat.readError'), { key: 'chat-read' });
        });
  }
  function count(item: ChatMessage, alert: boolean) {
    if (
      item.deleted ||
      item.userId === userId ||
      compare(item.id, read) <= 0 ||
      state.unread.has(item.id)
    )
      return;
    if (state.unread.size >= limit) {
      const oldest = state.unread.values().next().value;
      if (oldest) state.unread.delete(oldest);
    }
    state.unread.add(item.id);
    if (alert)
      notify(
        item.id,
        parseChatMarkdown(item.content, item.mentions, userId).mentions.some(
          (m) => m.userId === userId,
        ),
      );
  }
  function apply(event: Event) {
    if (event.kind === 'moderate') {
      const change = event.message;
      state.items = moderate(state.items, change);
      if (!('content' in change)) {
        state.unread.delete(change.id);
        if (state.reply?.id === change.id) state.reply = null;
      }
      return;
    }
    const item = event.message;
    if (compare(item.id, latest) <= 0) return;
    latest = item.id;
    if (!state.after && state.atBottom) {
      if (state.items.length >= limit) state.before = true;
      state.items = merge(state.items, [item]);
    } else {
      state.after = true;
      state.hasNew = true;
    }
    if (!state.reading || state.after || !state.atBottom) count(item, !state.reading);
  }
  function receive(event: Event) {
    if (!pending) {
      if (
        event.kind === 'create' &&
        state.phase === 'connected' &&
        state.reading &&
        !state.loading &&
        !state.target &&
        state.atBottom &&
        !state.after &&
        !event.message.deleted &&
        event.message.userId !== userId &&
        compare(event.message.id, latest) > 0
      )
        state.liveArrivals++;
      apply(event);
    } else if (pending.length < limit) pending.push(event);
    else reconnect();
  }
  function flushEvents() {
    const events = pending;
    pending = null;
    for (const event of events ?? []) apply(event);
  }
  async function participants(signal: AbortSignal) {
    const version = ++peopleVersion;
    try {
      const list = await api.participants(signal);
      if (signal.aborted || version !== peopleVersion) return;
      state.people = list;
      // 成员离开后保留本次加载中最后确认的资料，避免回退到旧头像。
      const online = new Map(list.map((person) => [person.id, person]));
      for (const item of state.items) {
        const person = online.get(item.userId);
        if (person) {
          item.nickname = person.nickname;
          item.avatarRevision = person.avatarRevision;
        }
      }
    } catch {
      if (!signal.aborted && version === peopleVersion) state.people = [];
    }
  }
  function disconnect() {
    request.abort();
    clearTimeout(reconnectTimer);
    clearTimeout(timer);
    pending = null;
    state.loading = false;
    state.sending = false;
    state.people = [];
    const hub = connection;
    connection = undefined;
    if (hub) void hub.stop().catch(() => {});
  }
  function stop() {
    disconnect();
    state.phase = 'stopped';
  }
  function dispose() {
    disposed = true;
    stop();
    retryId = retryKey = '';
    state.target = '';
    state.items = [];
    state.unread.clear();
    state.draft = { content: '', mentions: [] };
    state.reply = null;
  }
  function reconnect() {
    disconnect();
    const delay = [1000, 3000, 8000][attempts++];
    if (delay === undefined || disposed) {
      state.phase = 'disconnected';
      return;
    }
    state.phase = 'reconnecting';
    reconnectTimer = window.setTimeout(() => void start(), delay);
  }
  function connect() {
    attempts = 0;
    return start();
  }
  async function start() {
    if (disposed) return;
    disconnect();
    request = new AbortController();
    const { signal } = request;
    state.phase = attempts ? 'reconnecting' : 'connecting';
    state.error = '';
    try {
      const status = await api.status(signal);
      if (signal.aborted) return;
      state.status = status;
      const hub = new HubConnectionBuilder()
        .withUrl(api.hub(userId), {
          transport: HttpTransportType.WebSockets,
          skipNegotiation: true,
        })
        .configureLogging(LogLevel.None)
        .build();
      connection = hub;
      pending = [];
      hub.on('message.created', (message: ChatMessage) => {
        if (!signal.aborted) receive({ kind: 'create', message });
      });
      for (const name of ['message.deleted', 'message.restored'])
        hub.on(name, (message: ChatDeleted | ChatMessage) => {
          if (!signal.aborted) receive({ kind: 'moderate', message });
        });
      hub.on('presence.changed', () => {
        if (signal.aborted) return;
        clearTimeout(timer);
        timer = window.setTimeout(() => void participants(signal), 250);
      });
      hub.onclose(() => {
        if (signal.aborted) return;
        // 每次重连先用状态接口验证 Cookie，401 由统一客户端清理账号。
        reconnect();
      });
      await hub.start();
      if (signal.aborted) return;
      await synchronize(signal);
      if (signal.aborted) return;
      state.phase = 'connected';
      attempts = 0;
      flushEvents();
      void participants(signal);
    } catch (error) {
      if (signal.aborted) return;
      if (error instanceof ApiError && [401, 403, 404, 503].includes(error.status)) {
        disconnect();
        state.phase = 'unavailable';
      } else reconnect();
    }
  }
  async function synchronize(signal: AbortSignal) {
    const saved = await storage?.get(cursor).catch(() => null);
    if (signal.aborted) return;
    if (saved && /^[1-9]\d{0,18}$/.test(saved) && compare(saved, read) > 0) read = saved;
    const page = await api.messages(signal);
    if (signal.aborted) return;
    const tail = page.items.at(-1)?.id;
    // 只在服务端快照内重算未读。离线期间被撤回的消息也会从计数中消失。
    // 首次打开前的历史不计未读，后台首次打开后断线也沿用同一基准。
    baseline ??= tail ?? '0';
    const since = read || baseline;
    const missed: ChatMessage[] = [];
    if (tail && compare(since, tail) < 0) {
      let batch = page;
      for (;;) {
        missed.push(...batch.items.filter((item) => compare(item.id, since) > 0));
        if (
          !batch.hasMore ||
          !batch.nextCursor ||
          compare(batch.nextCursor, since) <= 0 ||
          missed.length >= limit ||
          !batch.items.length
        )
          break;
        const beforeId = batch.nextCursor;
        batch = await api.messages(signal, { beforeId });
        if (signal.aborted) return;
        if (batch.nextCursor && compare(batch.nextCursor, beforeId) >= 0) break;
      }
    }
    const anchor = state.anchor;
    const context = anchor
      ? await api.context(anchor, signal).catch((error) => {
          if (!(error instanceof ApiError && error.status === 404)) throw error;
          return null;
        })
      : null;
    if (signal.aborted) return;
    state.unread.clear();
    for (const item of missed.sort((a, b) => compare(a.id, b.id))) count(item, false);
    state.items = context?.items ?? page.items;
    state.before = context?.hasMoreBefore ?? page.hasMore;
    state.after = context?.hasMoreAfter ?? false;
    state.atBottom = !context;
    state.restoreAnchor = !!context;
    if (!context) state.anchor = '';
    if (tail && compare(tail, latest) > 0) latest = tail;
  }
  async function load(direction: 'before' | 'after' | 'latest' | 'context', id?: string) {
    if (state.loading || state.phase !== 'connected') return false;
    const { signal } = request;
    state.loading = true;
    state.error = '';
    state.retryLoad = undefined;
    pending = [];
    try {
      if (direction === 'context' && id) {
        const page = await api.context(id, signal);
        if (signal.aborted) return false;
        state.items = page.items;
        state.before = page.hasMoreBefore;
        state.after = page.hasMoreAfter;
      } else {
        const older = direction === 'before';
        const edge = older ? state.items[0] : state.items.at(-1);
        const cursor =
          direction === 'latest' || !edge
            ? undefined
            : older
              ? { beforeId: edge.id }
              : { afterId: edge.id };
        const page = await api.messages(signal, cursor);
        if (signal.aborted) return false;
        const overflow = state.items.length + page.items.length > limit;
        state.items = cursor ? merge(state.items, page.items, older) : page.items;
        if (!cursor) {
          state.before = page.hasMore;
          state.after = false;
        } else if (older) {
          state.before = page.hasMore;
          state.after ||= overflow;
        } else {
          state.after = page.hasMore;
          state.before ||= overflow;
        }
      }
      state.atBottom = direction === 'latest';
      return true;
    } catch (e) {
      if (!signal.aborted) {
        const missing = e instanceof ApiError && e.status === 404;
        state.retryLoad = missing ? undefined : { direction, id };
        state.error = t(missing ? 'chat.missing' : 'chat.loadError');
      }
      return false;
    } finally {
      if (!signal.aborted) {
        state.loading = false;
        flushEvents();
      }
    }
  }
  async function send() {
    const hub = connection;
    if (!hub || state.sending || state.phase !== 'connected') return;
    const draft = state.draft;
    const allowed = parseChatMarkdown(draft.content, draft.mentions, userId).mentions;
    const { content, mentions } = prepareMentions(draft.content, allowed);
    if (!content) return;
    const replyId = state.reply?.id ?? null;
    const key = JSON.stringify([content, mentions, replyId]);
    if (retryKey !== key) {
      retryKey = key;
      retryId = crypto.randomUUID();
    }
    state.sending = true;
    state.failure = '';
    try {
      const ack = await hub.invoke<ChatAck>('SendMessage', retryId, content, replyId, mentions);
      if (connection !== hub || ack.clientMessageId !== retryId) return;
      retryKey = '';
      if (state.draft === draft && state.reply?.id === (replyId ?? undefined)) {
        state.draft = { content: '', mentions: [] };
        state.reply = null;
      }
      if (state.after || !state.atBottom) await load('latest');
    } catch (error) {
      if (connection !== hub) return;
      const message = String(error);
      state.failure = t(
        message.includes('rate_limited')
          ? 'chat.rate'
          : message.includes('invalid_reply')
            ? 'chat.missing'
            : message.includes('invalid_mention')
              ? 'chat.invalidMention'
              : message.includes('blocked_content')
                ? 'chat.blocked'
                : 'chat.failed',
      );
    } finally {
      if (connection === hub) state.sending = false;
    }
  }
  void connect();
  return state;
}
