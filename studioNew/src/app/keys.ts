import type { InjectionKey } from 'vue'
import type { BootstrapResult } from './bootstrap'

export const BOOT_RESULT_KEY: InjectionKey<BootstrapResult> = Symbol('studioNew.boot')
