import { defineStore } from 'pinia';
import { computed, onScopeDispose, ref, shallowRef, watch } from 'vue';
import { useAuthStore } from '@/features/account';
import { dismissToastKey, showToast } from '@/shared/composables/useToast';
import { defaultT as t } from '@/i18n';
import type { BootstrapResult } from '@/contracts/boot';
import type { ChatSession } from './session';

// 桌面持有连接和通知，聊天窗口只负责显示和交互。
export const useChatHost = defineStore('chat-host', () => {
  const auth = useAuthStore();
  const session = shallowRef<ChatSession>();
  const loadFailed = ref(false);
  const locked = ref(false);
  const open = shallowRef<() => void>(() => {});
  const unread = computed(() => (auth.isVerified ? (session.value?.unread.size ?? 0) : 0));
  const key = 'chat-message';
  let mentionId: string | undefined;
  let toastTarget: string | undefined;
  function dismiss() {
    toastTarget = undefined;
    mentionId = undefined;
    dismissToastKey(key);
  }
  function notify(id: string, mentioned: boolean) {
    if (locked.value || !unread.value) return;
    if (mentioned) mentionId = id;
    const owner = session.value;
    const target = mentionId ?? id;
    toastTarget = target;
    showToast(mentionId ? t('chat.mention') : t('chat.unread', { count: unread.value }), {
      key,
      action: {
        label: t('chat.view'),
        run: () => {
          if (!session.value || session.value !== owner || locked.value || toastTarget !== target)
            return;
          session.value.target = target;
          open.value();
        },
      },
    });
  }
  function setLocked(value: boolean) {
    locked.value = value;
    if (value) dismiss();
  }
  function attach(room: ChatSession) {
    session.value = room;
  }
  let resume = false;
  function reset() {
    resume = false;
    loadFailed.value = false;
    session.value?.dispose();
    session.value = undefined;
    dismiss();
  }
  watch(() => auth.sessionGeneration, reset, { flush: 'sync' });
  watch(
    () => auth.status,
    (status) => {
      if (status === 'guest') reset();
      else if (status === 'authenticated' && resume) {
        resume = false;
        void session.value?.connect();
      } else if (status === 'offline' && session.value) {
        resume = session.value.phase !== 'stopped';
        session.value.stop();
        dismiss();
      }
    },
    { flush: 'sync' },
  );
  watch(unread, (count, oldCount) => {
    if (!count || (count < oldCount && toastTarget && !session.value?.unread.has(toastTarget)))
      dismiss();
  });
  return { session, loadFailed, locked, unread, open, notify, attach, reset, setLocked };
});

// 跟随桌面生命周期。登录后异步加载连接模块，不阻塞桌面挂载，也不提前加载聊天窗口。
export function useDesktopChat(boot?: Pick<BootstrapResult, 'scopeReady' | 'scopeStorage'>) {
  const host = useChatHost();
  const auth = useAuthStore();
  watch(
    [
      () => auth.isVerified && (!boot || boot.scopeReady.value) && auth.userId,
      () => auth.sessionGeneration,
      () => host.loadFailed,
    ],
    async ([id, generation, failed], _, onCleanup) => {
      if (!id || failed || host.session) return;
      let cancelled = false;
      onCleanup(() => {
        cancelled = true;
      });
      const current = () =>
        !cancelled &&
        auth.isVerified &&
        auth.userId === id &&
        generation === auth.sessionGeneration &&
        (!boot || boot.scopeReady.value) &&
        !host.session;
      try {
        const { createChat } = await import('./session');
        if (!current()) return;
        const storage = boot?.scopeStorage.value;
        host.attach(createChat(id, storage?.scope.userId === id ? storage : null, host.notify));
      } catch {
        if (current()) host.loadFailed = true;
      }
    },
    { immediate: true },
  );
  onScopeDispose(host.reset);
  return host;
}
