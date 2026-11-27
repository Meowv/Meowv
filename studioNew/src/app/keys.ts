import type { InjectionKey } from 'vue'
import type { ApiClient } from '@/core/api/client'
import type { AsyncStorage } from '@/core/storage/storage'
import type { ScopedStorage } from '@/core/storage/scopedStorage'
import type { HydrationCoordinator } from '@/core/storage/hydration'
import type { BootstrapResult } from './bootstrap'

/** Injection keys for the singletons created in `bootstrap.ts`. */
export const API_CLIENT_KEY: InjectionKey<ApiClient> = Symbol('studioNew.api')
export const BOOT_RESULT_KEY: InjectionKey<BootstrapResult> = Symbol('studioNew.boot')
export const STORAGE_KEY: InjectionKey<AsyncStorage | null> = Symbol('studioNew.storage')
export const SCOPED_STORAGE_KEY: InjectionKey<ScopedStorage | null> = Symbol('studioNew.scopedStorage')
export const HYDRATION_KEY: InjectionKey<HydrationCoordinator> = Symbol('studioNew.hydration')
