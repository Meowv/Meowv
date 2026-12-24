import { onScopeDispose, shallowReactive, watch, type Ref } from 'vue';
import { meowvOSApi, ApiError } from '@/core/api';
import type { ChatParticipant } from '@/core/api/types';

// 同一作者在消息列表和成员栏共用一份图片，离开列表或切换头像后释放。
export function useChatAvatars(profiles: Ref<Map<string, ChatParticipant>>) {
  const urls = shallowReactive(new Map<string, string>());
  const requests = new Map<string, { version: number; controller: AbortController }>();
  function remove(id: string) {
    requests.get(id)?.controller.abort();
    requests.delete(id);
    const url = urls.get(id);
    if (url) URL.revokeObjectURL(url);
    urls.delete(id);
  }
  watch(
    profiles,
    (people) => {
      for (const [id, request] of requests)
        if (people.get(id)?.avatarRevision !== request.version) remove(id);
      for (const { id, avatarRevision } of people.values()) {
        // 版本 0 仍可能有邮箱关联头像。
        if (requests.has(id)) continue;
        const controller = new AbortController();
        requests.set(id, { version: avatarRevision, controller });
        const { signal } = controller;
        async function load(attempt: number) {
          try {
            const blob = await meowvOSApi.chat.avatar(id, signal);
            if (!signal.aborted && /^image\/(png|jpeg|webp|gif)$/.test(blob.type))
              urls.set(id, URL.createObjectURL(blob));
          } catch (error) {
            if (signal.aborted) return;
            if (error instanceof ApiError && [401, 403, 404].includes(error.status)) return;
            const delay = [1000, 4000][attempt];
            if (delay === undefined) {
              requests.delete(id);
              return;
            }
            const timer = window.setTimeout(() => void load(attempt + 1), delay);
            signal.addEventListener('abort', () => clearTimeout(timer), { once: true });
          }
        }
        void load(0);
      }
    },
    { immediate: true },
  );
  onScopeDispose(() => {
    for (const id of requests.keys()) remove(id);
  });
  return urls;
}
