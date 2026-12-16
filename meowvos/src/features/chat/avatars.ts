import { onScopeDispose, shallowReactive, watch, type Ref } from 'vue';
import { meowvOSApi } from '@/core/api';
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
        if (!avatarRevision || requests.has(id)) continue;
        const controller = new AbortController();
        requests.set(id, { version: avatarRevision, controller });
        void meowvOSApi.chat
          .avatar(id, controller.signal)
          .then((blob) => {
            if (!controller.signal.aborted && blob.type === 'image/png')
              urls.set(id, URL.createObjectURL(blob));
          })
          .catch(() => {
            // 账号删除、头像移除或网络异常时只显示昵称首字。
          });
      }
    },
    { immediate: true },
  );
  onScopeDispose(() => {
    for (const id of requests.keys()) remove(id);
  });
  return urls;
}
