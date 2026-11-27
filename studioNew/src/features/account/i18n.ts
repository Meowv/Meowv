import { useSettingsStore } from '@/features/desktop/stores/settings'

export function accountT(key: string, params?: Record<string, string | number>): string {
  return useSettingsStore().t(key, params)
}
