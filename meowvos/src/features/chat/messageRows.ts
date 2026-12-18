import { computed, type Ref } from 'vue';
import { defaultT as t } from '@/i18n';
import type { ChatParticipant, ChatMessage } from '@/core/api/types';
import type { ChatSession } from './session';
import { parseChatMarkdown } from './chat-markdown';
import { useChatAvatars } from './avatars';
export function useMessageRows(chat: Readonly<Ref<ChatSession | undefined>>) {
  const profiles = computed(() => {
    const people = new Map<string, ChatParticipant>();
    for (const item of chat.value?.items ?? []) {
      people.set(item.userId, {
        id: item.userId,
        nickname: item.nickname,
        avatarRevision: item.avatarRevision,
      });
    }
    for (const person of chat.value?.people ?? []) people.set(person.id, person);
    return people;
  });
  const avatars = useChatAvatars(profiles);
  const duplicateNames = computed(() => {
    const names = new Set<string>();
    const duplicates = new Set<string>();
    for (const { nickname } of profiles.value.values()) {
      if (names.has(nickname)) duplicates.add(nickname);
      names.add(nickname);
    }
    return duplicates;
  });
  function nameFor(item: ChatMessage) {
    return profiles.value.get(item.userId)?.nickname ?? item.nickname;
  }
  function author(item: ChatMessage) {
    const name = nameFor(item);
    const suffix = duplicateNames.value.has(name) ? ' #' + item.userId.slice(-6) : '';
    return name + suffix + (item.userId === chat.value?.userId ? t('chat.self') : '');
  }
  const rendered = new WeakMap<ChatMessage, string>();
  function html(item: ChatMessage) {
    if (!rendered.has(item))
      rendered.set(
        item,
        parseChatMarkdown(item.content, item.mentions, chat.value?.userId ?? undefined).html,
      );
    return rendered.get(item);
  }
  const date = new Intl.DateTimeFormat('zh-CN', {
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
  const messageRows = computed(() =>
    (chat.value?.items ?? []).map((item, i, items) => {
      const previous = items[i - 1];
      const currentDate = new Date(item.createdAt);
      const previousDate = previous ? new Date(previous.createdAt) : currentDate;
      const elapsed = +currentDate - +previousDate;
      return {
        item,
        grouped:
          !!previous &&
          previous.userId === item.userId &&
          !previous.deleted &&
          !item.deleted &&
          !item.reply &&
          elapsed >= 0 &&
          elapsed < 5 * 60000 &&
          currentDate.toDateString() === previousDate.toDateString(),
      };
    }),
  );
  function tint(seed: string) {
    return 'hsl(' + (parseInt(seed.slice(-4), 16) % 360) + ' 48% 45%)';
  }
  return { nameFor, author, html, avatars, date, messageRows, tint };
}
