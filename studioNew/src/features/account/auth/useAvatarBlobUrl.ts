import { onBeforeUnmount, ref, watch } from 'vue'
import { useAuthStore } from '@/features/account/stores/auth'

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
  let generation = 0

  function release(): void {
    if (objectUrl) URL.revokeObjectURL(objectUrl)
    objectUrl = null
    blobUrl.value = null
  }

  async function load(): Promise<void> {
    const current = ++generation
    const source = auth.avatarUrl
    if (!source) {
      release()
      return
    }

    try {
      const response = await fetch(source, {
        headers: auth.token ? { Authorization: `Bearer ${auth.token}` } : {},
      })
      if (!response.ok) throw new Error(`avatar ${response.status}`)
      const blob = await response.blob()
      if (current !== generation) return
      release()
      objectUrl = URL.createObjectURL(blob)
      blobUrl.value = objectUrl
    } catch {
      // A missing/broken avatar must never break the profile window; fall back to the initial.
      if (current === generation) release()
    }
  }

  watch(() => auth.avatarUrl, () => void load())
  onBeforeUnmount(() => {
    generation++
    release()
  })

  return { blobUrl, load }
}
