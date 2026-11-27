/**
 * Local-only privacy policy: no feature-owned data leaves the browser without an explicit store
 * action. Namespaces here are for UI preferences, not for account data (which is scoped by
 * `core/storage/namespace.ts`).
 */
export const STORAGE_POLICY = {
  preferences: 'studio:preferences:v1',
  namespace(feature: string): string {
    return `studio:${feature}:v1`
  },
} as const

export function storageAvailable(): boolean {
  try {
    const key = '__studio_probe__'
    localStorage.setItem(key, '1')
    localStorage.removeItem(key)
    return true
  } catch {
    return false
  }
}
