import type { FeatureApp } from '@/app/registry'
import { useSyncStore } from './stores/sync'
import SyncConflictModal from './sync/SyncConflictModal.vue'

/**
 * Layout sync feature: no routes and no navigation entry; it is driven by auth state and desktop
 * mutations. Stop/start is called by the shell on account switch so a stale scope never pushes a
 * previous account's layout.
 */
export const layoutSyncFeature: FeatureApp = {
  id: 'layout-sync',
  routes: [],
}

export { useSyncStore, SyncConflictModal }
export {
  normalizeRemoteLayout,
  serializeLayoutForWire,
  roundTripLayout,
  roundTripPreserves,
} from './sync/normalize'
export { importLegacyLayout, describeImport } from './sync/migrate'
export type {
  ImportIssue,
  ImportOptions,
  ImportResult,
  ImportSeverity,
  ImportStats,
} from './sync/migrate'
export type { RemoteLayout, SyncConflict, SyncStrategy } from './sync/types'
