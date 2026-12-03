import { usePreferencesStore } from '@/features/preferences'

export function accountT(key: string, params?: Record<string, string | number>): string {
  return usePreferencesStore().t(key, params)
}
