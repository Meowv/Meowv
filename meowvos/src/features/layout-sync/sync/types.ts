import type { RemoteLayout } from '@/core/api/types';
import type { DesktopLayout } from '@/domain/desktop';

export type SyncStrategy = 'cloudOverwriteLocal' | 'localOverwriteCloud';

export interface SyncConflict {
  local: DesktopLayout;
  remote: RemoteLayout;
  localCount: number;
  remoteCount: number;
}
