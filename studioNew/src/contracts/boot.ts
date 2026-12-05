import type { InjectionKey, Ref } from 'vue';
import type { ScopedStorage } from '@/core/storage/scopedStorage';
import type { DesktopLayout } from '@/domain/desktop';

export interface BootstrapResult {
  scopeReady: Ref<boolean>;
  guestLayout: Readonly<Ref<DesktopLayout | null>>;
  bringGuestLayout: () => Promise<boolean>;
  scopeKey: Ref<number>;
  storageError: Ref<boolean>;
  scopeStorage: Readonly<Ref<ScopedStorage | null>>;
}

export const BOOT_RESULT_KEY: InjectionKey<BootstrapResult> = Symbol('studioNew.boot');
export const DESKTOP_READY_KEY: InjectionKey<() => void> = Symbol('studioNew.desktopReady');
