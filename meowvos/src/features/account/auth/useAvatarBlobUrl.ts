import { onBeforeUnmount, ref, watch } from 'vue';
import { useAuthStore } from '../stores/auth';
import { meowvOSApi } from '@/core/api';

/**
 * 读取当前用户头像，并在换号或卸载时释放对象 URL。
 *
 * `enabled` 让调用方按需取图：锁屏头像开关关闭或游客状态下不该产生请求。
 */
export function useAvatarBlobUrl(enabled: () => boolean = () => true) {
  const auth = useAuthStore();
  const blobUrl = ref<string | null>(null);
  let objectUrl: string | null = null;
  let controller: AbortController | undefined;

  function release(): void {
    if (objectUrl) URL.revokeObjectURL(objectUrl);
    objectUrl = null;
    blobUrl.value = null;
  }

  async function load(): Promise<void> {
    controller?.abort();
    controller = new AbortController();
    const signal = controller.signal;
    release();
    if (!auth.isAuthenticated || !enabled()) return;

    try {
      const blob = await meowvOSApi.user.readAvatar(signal);
      if (signal.aborted || !blob?.type.startsWith('image/')) return;
      objectUrl = URL.createObjectURL(blob);
      blobUrl.value = objectUrl;
    } catch {
      // 头像缺失或损坏不能影响资料窗口；退回首字母。
      if (!signal.aborted) release();
    }
  }

  watch(
    [() => auth.profile?.avatarRevision, () => auth.userId, () => enabled()],
    () => void load(),
    { immediate: true },
  );
  onBeforeUnmount(() => {
    controller?.abort();
    release();
  });

  return { blobUrl };
}
