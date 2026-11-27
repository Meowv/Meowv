/**
 * Layout-sync wire shapes, owned by the core API contract.
 *
 * `RemoteLayout` is `LayoutEnvelope` (`{layout, updated_at, revision, exists}`); the client keeps a
 * three-way `SyncConflict` with both item counts so the modal never silently picks a side.
 */
export type { RemoteLayout, SyncConflict, SyncStrategy } from '@/core/api/types'
