import type { FeatureApp } from '@/app/registry'
import { settingsWindowRect } from '@/shared/windows/geometry'

export const browserDataFeature: FeatureApp = {
  id: 'browser-data',
  routes: [],
  windows: (['bookmarks', 'history'] as const).map((mode) => ({
    id: mode,
    titleKey: `desktop.searchMode.${mode}`,
    load: () => import('./BrowserDataWindow.vue'),
    placement: { initialRect: settingsWindowRect },
    props: (t, payload) => ({ t, mode, initialQuery: payload }),
  })),
}
