import type { InjectionKey, Ref } from 'vue';
import type { ScopedStorage } from '@/core/storage/scopedStorage';

export interface BootstrapResult {
  scopeReady: Ref<boolean>;
  scopeKey: Ref<number>;
  storageError: Ref<boolean>;
  scopeStorage: Readonly<Ref<ScopedStorage | null>>;
}

export const BOOT_RESULT_KEY: InjectionKey<BootstrapResult> = Symbol('studioNew.boot');
export type PrepareDesktopVisual = (timeoutMs: number, signal: AbortSignal) => Promise<void>;
export const DESKTOP_READY_KEY: InjectionKey<(prepareVisual?: PrepareDesktopVisual) => void> =
  Symbol('studioNew.desktopReady');
