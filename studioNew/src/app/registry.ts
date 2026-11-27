import type { RouteRecordRaw } from 'vue-router'
import { isCapabilityEnabled } from './capability'
import { desktopFeature } from '@/features/desktop'
import { accountFeature } from '@/features/account'
import { layoutSyncFeature } from '@/features/layout-sync'
import { exploreFeature } from '@/features/explore'
import { providersFeature } from '@/features/providers'
import { settingsFeature } from '@/features/settings'
import { adminFeature } from '@/features/admin'

/** Navigation metadata contributed by a feature; the shell is driven entirely by this. */
export interface FeatureNav {
  label: string
  icon: string
  order?: number
  capability?: string
}

/** Capability state plus optional gate key, or a bare gate key string. */
export type FeatureCapability =
  | string
  | { state: 'Keep' | 'Adapt' | 'Gate' | 'Defer'; key?: string }

/** Returns the gate key when a capability is actually gated off by config. */
export function capabilityGate(capability?: FeatureCapability): string | undefined {
  if (capability === undefined) return undefined
  if (typeof capability === 'string') return capability
  return capability.state === 'Gate' ? capability.key : undefined
}

/** Contract every feature directory exports from its barrel. */
export interface FeatureApp {
  id: string
  path?: string
  nav?: FeatureNav
  routes: RouteRecordRaw[]
  capability?: FeatureCapability
  setup?: () => void | Promise<void>
}

/**
 * Adding a feature = adding a directory + one entry here. The shell, router and bootstrap need no
 * changes. `adminFeature.routes` is empty because admin has its own HTML entry.
 */
export const featureApps: FeatureApp[] = [
  desktopFeature,
  accountFeature,
  layoutSyncFeature,
  exploreFeature,
  providersFeature,
  settingsFeature,
  adminFeature,
]

/** Features visible in the shell navigation, gated by capability and sorted by `order`. */
export function visibleNavigation(): Array<FeatureApp & { nav: FeatureNav }> {
  return featureApps
    .filter((feature): feature is FeatureApp & { nav: FeatureNav } => feature.nav !== undefined)
    .filter((feature) => {
      const gate = capabilityGate(feature.nav.capability ?? feature.capability)
      return gate === undefined || isCapabilityEnabled(gate)
    })
    .sort((a, b) => (a.nav.order ?? 100) - (b.nav.order ?? 100))
}
