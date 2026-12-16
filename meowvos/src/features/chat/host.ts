import { defineStore } from 'pinia';
import { computed, ref, shallowRef, watch } from 'vue';
import { useAuthStore } from '@/features/account';
import { dismissToastKey, showToast } from '@/shared/composables/useToast';
import { defaultT as t } from '@/i18n';
import type { ChatSession } from './session';

// 桌面只持有会话引用，首次打开应用才加载编辑器和 SignalR。
export const useChatHost = defineStore('chat-host', () => {
  const auth = useAuthStore();
  const session = shallowRef<ChatSession>();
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
  return { session, locked, unread, open, notify, attach, reset, setLocked };
});
