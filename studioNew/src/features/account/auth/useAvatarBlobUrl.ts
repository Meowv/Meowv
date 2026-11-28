import { onBeforeUnmount, ref, watch } from 'vue'
import { useAuthStore } from '@/features/account/stores/auth'
import { studioApi } from '@/core/api'

/**
 * Loads the authenticated avatar as an object URL.
 *
 * The avatar endpoint requires a Bearer token and lives under `/api/studio`, so it cannot be used
 * as a plain `<img src>` (browsers never send our Authorization header for image loads). Fetch it
 * with the header, turn the response into a blob URL, and release that URL when the source changes
 * or the component unmounts.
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
      // A missing/broken avatar must never break the profile window; fall back to the initial.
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
