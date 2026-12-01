import { onBeforeUnmount, ref, watch } from 'vue'
import { useAuthStore } from '@/features/account/stores/auth'
import { studioApi } from '@/core/api'

/**
 * 将带鉴权的头像加载为 object URL。
 *
 * 头像接口位于 `/api/studio` 且需要 Bearer token，不能直接作为 `<img src>`
 * （浏览器加载图片时不会发送我们的 Authorization 头）。因此带头请求后转为 blob URL，
 * 并在地址变化或组件卸载时释放。
 */
export function useAvatarBlobUrl() {
  const auth = useAuthStore()
  const blobUrl = ref<string | null>(null)
  let objectUrl: string | null = null
  let controller: AbortController | undefined

  function release(): void {
    if (objectUrl) URL.revokeObjectURL(objectUrl)
    objectUrl = null
    blobUrl.value = null
  }

  async function load(): Promise<void> {
    controller?.abort()
    controller = new AbortController()
    const signal = controller.signal
    release()
    const source = auth.avatarUrl
    if (!source || !auth.isAuthenticated) return

    try {
      const blob = await studioApi.user.readAvatar(signal)
      if (signal.aborted || !blob?.type.startsWith('image/')) return
      objectUrl = URL.createObjectURL(blob)
      blobUrl.value = objectUrl
    } catch {
      // 头像缺失或损坏不能影响资料窗口；退回首字母。
      if (!signal.aborted) release()
    }
  }

  watch([() => auth.avatarUrl, () => auth.token, () => auth.userId], () => void load(), { immediate: true })
  onBeforeUnmount(() => {
    controller?.abort()
    release()
  })

  return { blobUrl }
}
