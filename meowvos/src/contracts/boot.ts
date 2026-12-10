import type { InjectionKey, Ref } from 'vue';
import type { ScopedStorage } from '@/core/storage/scopedStorage';
import type { StorageStatus } from '@/core/storage/storage';

export interface BootstrapResult {
  scopeReady: Ref<boolean>;
  scopeKey: Ref<number>;
  storageError: Ref<boolean>;
  /** 存储可用性；`read-only` 与 `quota-exceeded` 表示本次会话无法持久化。 */
  storageStatus: Ref<StorageStatus>;
  scopeStorage: Readonly<Ref<ScopedStorage | null>>;
  /** 释放监听器、Watcher 与同步会话；重复调用无副作用。 */
  dispose: () => void;
}

export const BOOT_RESULT_KEY: InjectionKey<BootstrapResult> = Symbol('meowvOS.boot');
export type PrepareDesktopVisual = (timeoutMs: number, signal: AbortSignal) => Promise<void>;
export const DESKTOP_READY_KEY: InjectionKey<(prepareVisual?: PrepareDesktopVisual) => void> =
  Symbol('meowvOS.desktopReady');
