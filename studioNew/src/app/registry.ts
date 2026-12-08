import { appsFeature } from '@/features/app-launcher'
import { APP_REGISTRY } from '@/domain/systemApps'
import { widgetAppFeature } from '@/features/widgets'
import { defineAsyncComponent } from 'vue'
import type { FeatureApp, FeatureNav, FeatureWindow } from '@/contracts/feature'
import { isCapabilityEnabled } from './capability'
import { desktopFeature } from '@/features/desktop'
import { accountFeature } from '@/features/account'
import { exploreFeature } from '@/features/explore'
import { menuBarFeature } from '@/features/menu-bar'
import { notesFeature } from '@/features/notes'
import { wallpaperFeature } from '@/features/wallpaper'
import { settingsFeature } from '@/features/settings'

/** 若某能力确实被配置关闭，则返回其开关名。 */
function capabilityGate(capability?: string): string | undefined {
  if (capability === undefined) return undefined
  return capability
}

/**
 * 新增功能 = 新增目录 + 在此登记一项；外壳、路由和启动流程都无需改动。
 * 纯库模块与独立的后台 HTML 入口不在此登记：它们不提供路由、导航项或窗口。
 */
const featureApps: FeatureApp[] = [
  desktopFeature,
  accountFeature,
  exploreFeature,
  settingsFeature,
  wallpaperFeature,
  notesFeature,
  menuBarFeature,
  widgetAppFeature,
  appsFeature,
]

export function enabledFeatures(): FeatureApp[] {
  return featureApps.filter((feature) => {
    const gate = capabilityGate(feature.capability)
    return gate === undefined || isCapabilityEnabled(gate)
  })
}

const featureWindows = new Map<string, FeatureWindow & { component: ReturnType<typeof defineAsyncComponent> }>()
for (const definition of enabledFeatures().flatMap((feature) => feature.windows ?? [])) {
  if (featureWindows.has(definition.id)) throw new Error(`Duplicate feature window: ${definition.id}`)
  const app = APP_REGISTRY.find(({ windowId }) => definition.id === windowId)
  featureWindows.set(definition.id, {
    ...definition,
    ...(app && { stage: { key: app.id, icon: app.icon }, showInDock: true }),
    component: defineAsyncComponent(definition.load),
  })
}

export function featureWindow(id: string) {
  return featureWindows.get(id)
}

/** 应用外壳导航中可见的功能：按能力开关过滤，并按 `order` 排序。 */
export function visibleNavigation(): Array<FeatureApp & { nav: FeatureNav }> {
  return enabledFeatures()
    .filter((feature): feature is FeatureApp & { nav: FeatureNav } => feature.nav !== undefined)
    .filter((feature) => {
      const gate = capabilityGate(feature.capability)
      return gate === undefined || isCapabilityEnabled(gate)
    })
    .sort((a, b) => (a.nav.order ?? 100) - (b.nav.order ?? 100))
}

export function launcherApps() {
  return APP_REGISTRY.filter((app) => app.showInLauncher && featureWindows.has(app.windowId))
}
