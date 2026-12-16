import type { ChatMessage, ChatReply, ChatDeleted } from '@/core/api/types';
import { markdownSummary } from './chat-markdown';

export const limit = 300;
export function compare(a: string, b: string) {
  return a.length - b.length || (a === b ? 0 : a < b ? -1 : 1);
}
export function quote(message: ChatMessage): ChatReply {
  return {
    id: message.id,
    nickname: message.nickname,
    content: message.deleted ? '' : markdownSummary(message.content),
    deleted: message.deleted,
    unavailable: false,
    revision: message.revision,
  };
}
export function merge(current: ChatMessage[], incoming: ChatMessage[], older = false) {
  const items = new Map(current.map((item) => [item.id, item]));
  for (const item of incoming) {
    const saved = items.get(item.id);
    if (!saved || saved.revision <= item.revision) items.set(item.id, item);
  }
  const sorted = [...items.values()].sort((a, b) => compare(a.id, b.id));
  return older ? sorted.slice(0, limit) : sorted.slice(-limit);
}
export function moderate(items: ChatMessage[], event: ChatDeleted | ChatMessage) {
  const restored = 'content' in event;
  const unavailable = !restored && event.permanent;
  const reply: ChatReply = restored
    ? quote(event)
    : {
        id: event.id,
        content: '',
        nickname: '',
        deleted: true,
        unavailable,
        revision: event.revision,
      };
  return items.flatMap((item) => {
    if (item.id === event.id && item.revision <= event.revision) {
      if (unavailable) return [];
      return [
        restored
          ? event
          : {
              ...item,
              content: '',
              mentions: [],
              deleted: true,
              reply: null,
              revision: event.revision,
            },
      ];
    }
    if (item.reply?.id === event.id && item.reply.revision <= event.revision)
      return [{ ...item, reply }];
    return [item];
  });
}
