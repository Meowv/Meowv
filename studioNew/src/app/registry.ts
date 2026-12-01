import { defineAsyncComponent, type AsyncComponentLoader } from 'vue'
import type { RouteRecordRaw } from 'vue-router'
import type { WindowPlacement } from '@/shared/windows/geometry'
import { isCapabilityEnabled } from './capability'
import { desktopFeature } from '@/features/desktop'
import { accountFeature } from '@/features/account'
import { exploreFeature } from '@/features/explore'
import { settingsFeature } from '@/features/settings'

/** 功能提供的导航元数据；应用外壳完全由它驱动。 */
interface FeatureNav {
  labelKey: string
  icon: string
  order?: number
}

/** 若某能力确实被配置关闭，则返回其开关名。 */
function capabilityGate(capability?: string): string | undefined {
  if (capability === undefined) return undefined
  return capability
}

type WindowTranslate = (key: string, params?: Record<string, string | number>) => string

interface FeatureWindow {
  id: string
  load: AsyncComponentLoader
  placement: WindowPlacement
  titleKey: string | ((payload?: string) => string)
  props?: (translate: WindowTranslate, payload?: string) => Record<string, unknown>
}

/** 每个功能目录的 barrel 文件都必须导出的契约。 */
export interface FeatureApp {
  id: string
  path?: string
  nav?: FeatureNav
  /** 只有提供整页入口的功能才填写；纯窗口功能留空。 */
  routes?: RouteRecordRaw[]
  windows?: readonly FeatureWindow[]
  capability?: string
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
  featureWindows.set(definition.id, { ...definition, component: defineAsyncComponent(definition.load) })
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
