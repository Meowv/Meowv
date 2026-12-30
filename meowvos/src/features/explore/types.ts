import type { PresetSite, SearchResult } from '@/core/api/types';

export type { PresetCategory, PresetSite, SearchResult } from '@/core/api/types';

export type ExploreSite = PresetSite | SearchResult;

/** 由 WindowHost 注入；签名与 `usePreferencesStore().t` 相同。 */
export type ExploreTranslate = (key: string, params?: Record<string, string | number>) => string;
