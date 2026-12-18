import type { InjectionKey, Ref } from 'vue';
export interface AnalyticsPreference {
  enabled: Readonly<Ref<boolean>>;
  setEnabled: (value: boolean) => Promise<void>;
}
export const ANALYTICS_KEY: InjectionKey<AnalyticsPreference> = Symbol('analytics');
