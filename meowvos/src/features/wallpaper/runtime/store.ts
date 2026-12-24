import { defineStore } from 'pinia';
import { computed, ref, shallowRef, watch } from 'vue';
import { meowvOSApi } from '@/core/api';
import { usePreferencesStore } from '@/features/preferences';
import type { ScopedStorage } from '@/core/storage/scopedStorage';
import {
  DEFAULT_WALLPAPER_CATEGORY,
  DEFAULT_WALLPAPER_COLOR,
  defaultWallpaperConfig,
  wallpaperSourceKey,
  wallpaperUrlIsAllowed,
  type WallpaperAppPreferences,
  type WallpaperConfig,
  type WallpaperEffects,
  type WallpaperSource,
} from '@/domain/wallpaper';
import { defaultT } from '@/i18n';
import { showToast } from '@/shared/composables/useToast';
import { wallpaperRepository, resetWallpaperRepository } from '../catalog/repository';
import type { WallpaperItem } from '../catalog/types';
import { catalogMedia } from '../catalog/mediaSources';
import { prepareWallpaper } from './media';
import { restoreWallpaper } from './persistence';

const KEY = 'wallpaper-config:v1';
const HISTORY_LIMIT = 40;
type ApplicationSource = Extract<WallpaperSource, { kind: 'catalog' }>;
type Target = 'manual' | 'lockScreen' | 'app';
type Changes = Partial<State>;

interface DailyDefault {
  date: string;
  source: WallpaperSource | null;
}
type DailyDefaultGetter = (signal: AbortSignal) => Promise<{ date: string; url: string }>;

interface State {
  config: WallpaperConfig;
  favorites: WallpaperItem[];
  history: ApplicationSource[];
  historyIndex: number;
  /** 仅在用户没有自选壁纸时生效；date 为空或 source 为空表示需要拉取默认壁纸。 */
  daily: DailyDefault | null;
}

function initialState(config = defaultWallpaperConfig(), daily: DailyDefault | null = null): State {
  return { config, favorites: [], history: [], historyIndex: -1, daily };
}

function defaultColor(source: WallpaperSource): boolean {
  return (
    source.kind === 'color' && source.color.toLowerCase() === DEFAULT_WALLPAPER_COLOR.toLowerCase()
  );
}

function localDate(): string {
  const now = new Date();
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

function validDefaultSource(value: unknown): WallpaperSource | null {
  if (!value || typeof value !== 'object') return null;
  const source = value as Partial<WallpaperSource>;
  if (source.kind === 'color') {
    return typeof source.color === 'string' && /^#[a-f\d]{6}$/i.test(source.color)
      ? (source as WallpaperSource)
      : null;
  }
  if (source.kind !== 'remote' && source.kind !== 'catalog') return null;
  if (source.mediaType !== 'image' && source.mediaType !== 'video') return null;
  if (typeof source.url !== 'string') return null;
  if (!wallpaperUrlIsAllowed(source.url, source.kind === 'catalog')) return null;
  return source as WallpaperSource;
}

function restoreDailyDefault(value: unknown): DailyDefault | null {
  if (!value || typeof value !== 'object') return null;
  const stored = value as { date?: unknown; source?: unknown };
  if (typeof stored.date !== 'string') return null;
  // 旧版缓存只存了 Bing 每日图的 url；默认来源已改为分类壁纸，不能继续沿用。
  const source = validDefaultSource(stored.source);
  return source ? { date: stored.date, source } : null;
}

function copyConfig(config: WallpaperConfig): WallpaperConfig {
  const next = structuredClone(config);
  // Keep media identities stable while an effect slider is moving.
  next.desktop.manual.source = config.desktop.manual.source;
  next.desktop.app.current = config.desktop.app.current;
  next.lockScreen.independent.source = config.lockScreen.independent.source;
  return next;
}

export function catalogSource(item: WallpaperItem): ApplicationSource | null {
  if (
    !Number.isSafeInteger(item.id) ||
    item.id < 1 ||
    !['desktop', 'mobile'].includes(item.deviceType) ||
    !['static', 'dynamic'].includes(item.contentType)
  )
    return null;
  const mediaType = item.contentType === 'dynamic' ? 'video' : 'image';
  const media = catalogMedia(item);
  const url = media.apply;
  if (!url) return null;
  return {
    kind: 'catalog',
    mediaType,
    url,
    device: item.deviceType,
    wallpaperId: item.id,
    title: item.title ?? undefined,
    posterUrl: media.cover,
  };
}

export function wallpaperError(error: unknown): string {
  const reason = error instanceof Error ? error.message : '';
  const key = ['url', 'format', 'size', 'storage', 'empty', 'missing', 'save'].includes(reason)
    ? reason
    : 'media';
  return defaultT('wallpaper.error.' + key);
}

export const useWallpaperStore = defineStore('wallpaper', () => {
  const settings = usePreferencesStore();
  const state = shallowRef(initialState());
  const storage = shallowRef<ScopedStorage | null>(null);
  const scopeVersion = ref(0);
  const loading = ref(false);
  const dailyRequests = ref(0);
  const unavailable = ref(false);
  const previews = ref<Partial<Record<Target, Partial<WallpaperEffects>>>>({});
  const dailySource = computed<WallpaperSource | null>(() => {
    const { daily, config } = state.value;
    const source = validDefaultSource(daily?.source);
    if (!source) return null;
    if (config.desktop.manager !== 'manual' || config.desktop.app.current) return null;
    if (!defaultColor(config.desktop.manual.source)) return null;
    return source;
  });
  const active = computed(() => {
    const { desktop } = state.value.config;
    return desktop.manager === 'app' && desktop.app.current
      ? {
          source: desktop.app.current,
          effects: { ...desktop.app.preferences.effects, ...previews.value.app },
        }
      : {
          ...desktop.manual,
          source: dailySource.value ?? desktop.manual.source,
          effects: { ...desktop.manual.effects, ...previews.value.manual },
        };
  });
  const waitingForDailyDefault = computed(() => {
    const { desktop } = state.value.config;
    return (
      dailyRequests.value > 0 &&
      !dailySource.value &&
      desktop.manager === 'manual' &&
      !desktop.app.current &&
      defaultColor(desktop.manual.source)
    );
  });
  const randomSelectionIssue = computed(() => {
    const random = state.value.config.desktop.app.preferences.random;
    if (random.scope === 'categories' && !random.categoryIds.length) return 'categories';
    if (
      random.scope === 'favorites' &&
      !state.value.favorites.some(
        (item) =>
          random.devices.includes(item.deviceType) &&
          (random.content === 'all' || random.content === item.contentType) &&
          catalogMedia(item).apply,
      )
    )
      return 'favorites';
    return null;
  });
  const lockScreen = computed(() => {
    const { lockScreen } = state.value.config;
    return lockScreen.followDesktop
      ? active.value
      : {
          ...lockScreen.independent,
          source: defaultColor(lockScreen.independent.source)
            ? (dailySource.value ?? lockScreen.independent.source)
            : lockScreen.independent.source,
          effects: { ...lockScreen.independent.effects, ...previews.value.lockScreen },
        };
  });
  let queue = Promise.resolve();
  let currentRequest: AbortController | null = null;
  let scopeRequest = new AbortController();
  let appliedPreference: string | undefined;
  let automaticRequest: AbortController | null = null;

  async function read(target: ScopedStorage): Promise<State | null> {
    await queue;
    return target.getJson<State>(KEY);
  }

  function resetScope(): void {
    currentRequest?.abort();
    scopeRequest.abort();
    scopeRequest = new AbortController();
    currentRequest = null;
    loading.value = false;
    dailyRequests.value = 0;
    unavailable.value = false;
    previews.value = {};
    scopeVersion.value++;
    storage.value = null;
    state.value = initialState();
    resetWallpaperRepository();
  }

  function restore(scope: ScopedStorage | null, data: State | null): void {
    storage.value = scope;
    const synced = settings.readExtra<{ config?: unknown; favorites?: unknown[] }>('wallpaper');
    appliedPreference = JSON.stringify(synced);
    const config = restoreWallpaper(
      ((synced?.config ?? data?.config) as WallpaperConfig | undefined) ?? null,
    );
    const history = Array.isArray(data?.history)
      ? data.history
          .filter(
            (entry) =>
              entry?.kind === 'catalog' &&
              typeof entry.url === 'string' &&
              wallpaperUrlIsAllowed(entry.url),
          )
          .slice(-HISTORY_LIMIT)
      : [];
    const index = Number.isInteger(data?.historyIndex) ? data!.historyIndex : history.length - 1;
    const storedDaily = data?.daily;
    const daily =
      restoreDailyDefault(storedDaily) ??
      (config.desktop.manager === 'manual' &&
      defaultColor(config.desktop.manual.source) &&
      !config.desktop.app.current &&
      defaultColor(config.lockScreen.independent.source)
        ? { date: '', source: null }
        : null);
    state.value = {
      config,
      history,
      historyIndex: Math.min(history.length - 1, Math.max(-1, index)),
      favorites: Array.isArray(synced?.favorites ?? data?.favorites)
        ? ((synced?.favorites ?? data?.favorites) as WallpaperItem[]).filter(
            (item) => item && catalogSource(item),
          )
        : [],
      daily,
    };
  }

  function applySyncedWallpaper(scope: ScopedStorage): void {
    if (scope !== storage.value || settings.preferencePending || settings.preferenceConflict)
      return;
    const synced = JSON.stringify(settings.readExtra('wallpaper'));
    if (appliedPreference === synced) return;
    automaticRequest?.abort();
    // 云端删除时恢复默认配置；最近使用和每日缓存始终留在本机。
    restore(scope, { ...state.value, config: defaultWallpaperConfig(), favorites: [] });
    if (!dailyRequests.value && state.value.daily && !state.value.daily.source)
      void refreshDefaultWallpaper((signal) => meowvOSApi.wallpaper.bingDaily(signal));
  }

  function persist(
    update: (previous: State) => Changes,
    signal: AbortSignal,
    localOnly = false,
  ): Promise<boolean> {
    const scope = storage.value;
    const version = scopeVersion.value;
    const task = queue.then(async () => {
      if (signal.aborted || version !== scopeVersion.value) return false;
      const changes = update(state.value);
      const result = { ...state.value, ...changes };
      if (scope) {
        try {
          await scope.setJson(KEY, {
            history: result.history,
            historyIndex: result.historyIndex,
            daily: result.daily,
          });
          if (version !== scopeVersion.value || signal.aborted) return false;
          if (!localOnly && (changes.config || changes.favorites)) {
            const preference = { config: result.config, favorites: result.favorites };
            if (!(await settings.writeExtra('wallpaper', preference))) throw new Error('save');
            if (version === scopeVersion.value) appliedPreference = JSON.stringify(preference);
          }
        } catch {
          throw new Error('save');
        }
      }
      if (version !== scopeVersion.value) return false;
      // 缓存落盘期间可能已经收到云端配置；只提交本次实际更新的字段。
      state.value = { ...state.value, ...changes };
      return true;
    });
    queue = task.then(
      () => {},
      () => {},
    );
    return task;
  }

  async function saveSource(
    target: Target,
    source: WallpaperSource,
    signal: AbortSignal,
    fixed = false,
    historyIndex?: number,
    automatic = false,
  ): Promise<boolean> {
    source = { ...source };
    const prepared = await prepareWallpaper(source, signal);
    try {
      const saved = await persist(
        (previous) => {
          const config = copyConfig(previous.config);
          if (target === 'manual') {
            config.desktop.manual.source = source;
            config.desktop.manager = 'manual';
          } else if (target === 'lockScreen') {
            config.lockScreen.independent.source = source;
            config.lockScreen.followDesktop = false;
          } else {
            config.desktop.app.current = source;
            config.desktop.manager = 'app';
            if (fixed) config.desktop.app.preferences.mode = 'fixed';
            if (source.kind === 'catalog') {
              if (historyIndex !== undefined) return { config, historyIndex };
              const history = [
                ...previous.history
                  .slice(0, previous.historyIndex + 1)
                  .filter((entry) => entry.wallpaperId !== source.wallpaperId),
                source,
              ].slice(-HISTORY_LIMIT);
              return { config, daily: null, history, historyIndex: history.length - 1 };
            }
          }
          return { config, daily: null };
        },
        signal,
        automatic,
      );
      return saved;
    } finally {
      prepared.release();
    }
  }

  async function run(
    operation: (signal: AbortSignal) => Promise<boolean>,
    automatic = false,
  ): Promise<boolean> {
    if (automatic && currentRequest) return false;
    currentRequest?.abort();
    const request = new AbortController();
    currentRequest = request;
    automaticRequest = automatic ? request : null;
    loading.value = true;
    try {
      return await operation(request.signal);
    } catch (error) {
      if (request.signal.aborted) return false;
      throw error;
    } finally {
      if (currentRequest === request) {
        currentRequest = null;
        automaticRequest = null;
        loading.value = false;
      }
    }
  }

  async function catalogDefaultSource(signal: AbortSignal): Promise<WallpaperSource | null> {
    const categories = await wallpaperRepository.categories('desktop', 'dynamic', signal);
    const category =
      categories.find(
        (entry) => entry.parentId === null && entry.name === DEFAULT_WALLPAPER_CATEGORY,
      ) ?? categories.find((entry) => entry.name === DEFAULT_WALLPAPER_CATEGORY);
    if (!category) return null;
    const page = await wallpaperRepository.query(
      {
        device: 'desktop',
        content: 'dynamic',
        categoryId: category.id,
        keyword: null,
        cursor: null,
        pageSize: 1,
      },
      signal,
    );
    const item = page.items[0];
    return item ? catalogSource(item) : null;
  }

  async function refreshDefaultWallpaper(getFallback?: DailyDefaultGetter): Promise<boolean> {
    const daily = state.value.daily;
    if (!daily || (daily.source && daily.date === localDate())) return false;
    const version = scopeVersion.value;
    dailyRequests.value++;
    try {
      let date = localDate();
      let source: WallpaperSource | null = null;
      try {
        source = await catalogDefaultSource(scopeRequest.signal);
      } catch {
        if (scopeRequest.signal.aborted) return false;
      }
      if (!source && getFallback) {
        const payload = await getFallback(scopeRequest.signal);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(payload.date) || !wallpaperUrlIsAllowed(payload.url))
          return false;
        date = payload.date;
        source = { kind: 'remote', mediaType: 'image', url: payload.url };
      }
      if (!source) return false;
      if (version !== scopeVersion.value || scopeRequest.signal.aborted) return false;
      return await persist(() => ({ daily: { date, source } }), scopeRequest.signal);
    } catch {
      return false;
    } finally {
      if (version === scopeVersion.value) dailyRequests.value--;
    }
  }

  async function resetToDaily(): Promise<boolean> {
    currentRequest?.abort();
    try {
      const saved = await persist(
        () => ({
          config: defaultWallpaperConfig(),
          daily: { date: '', source: null },
          history: [],
          historyIndex: -1,
        }),
        scopeRequest.signal,
      );
      if (saved) await refreshDefaultWallpaper((signal) => meowvOSApi.wallpaper.bingDaily(signal));
      return saved;
    } catch {
      return false;
    }
  }

  function setWallpaper(
    target: 'manual' | 'lockScreen',
    source: WallpaperSource,
  ): Promise<boolean> {
    if (source.kind === 'remote' && !wallpaperUrlIsAllowed(source.url))
      return Promise.reject(new Error('url'));
    return run((signal) => saveSource(target, source, signal));
  }

  function applyCatalog(item: WallpaperItem, fixed = false): Promise<boolean> {
    const source = catalogSource(item);
    if (!source) return Promise.reject(new Error('media'));
    return run((signal) => saveSource('app', source, signal, fixed));
  }

  function updateConfig(change: (config: WallpaperConfig) => void): Promise<boolean> {
    return persist((previous) => {
      const config = copyConfig(previous.config);
      change(config);
      return { config };
    }, scopeRequest.signal);
  }

  function previewEffects(target: Target, patch?: Partial<WallpaperEffects>): void {
    previews.value = {
      ...previews.value,
      [target]: patch ? { ...previews.value[target], ...patch } : undefined,
    };
  }

  async function setEffects(target: Target, patch: Partial<WallpaperEffects>): Promise<boolean> {
    const version = scopeVersion.value;
    try {
      return await updateConfig((config) => {
        const effects =
          target === 'app'
            ? config.desktop.app.preferences.effects
            : target === 'lockScreen'
              ? config.lockScreen.independent.effects
              : config.desktop.manual.effects;
        Object.assign(effects, patch);
      });
    } finally {
      const draft = previews.value[target];
      if (version === scopeVersion.value && draft) {
        const remaining = Object.fromEntries(
          Object.entries(draft).filter(
            ([key, value]) => patch[key as keyof WallpaperEffects] !== value,
          ),
        );
        previews.value = { ...previews.value, [target]: remaining };
      }
    }
  }

  function updateAppPreferences(
    change: (options: WallpaperAppPreferences) => void,
  ): Promise<boolean> {
    return updateConfig((config) => change(config.desktop.app.preferences));
  }

  function toggleFavorite(item: WallpaperItem): Promise<boolean> {
    return persist(
      (previous) => ({
        favorites: previous.favorites.some((value) => value.id === item.id)
          ? previous.favorites.filter((value) => value.id !== item.id)
          : [...previous.favorites, item],
      }),
      scopeRequest.signal,
    );
  }

  async function nextWallpaper(automatic = false, takeOver = false): Promise<boolean> {
    if (!takeOver && state.value.config.desktop.manager !== 'app') return false;
    return run(async (signal) => {
      const { config, favorites, history } = state.value;
      const { random } = config.desktop.app.preferences;
      const current = config.desktop.app.current;
      const forwardIndex = state.value.historyIndex + 1;
      const forward = state.value.historyIndex >= 0 ? history[forwardIndex] : undefined;
      if (!automatic && !takeOver && forward)
        return saveSource('app', forward, signal, false, forwardIndex);
      const excludeIds = current?.kind === 'catalog' ? [current.wallpaperId] : [];
      const recentIds = random.avoidRepeat ? history.slice(-8).map((item) => item.wallpaperId) : [];
      const query = {
        devices: random.devices,
        contents: random.content === 'all' ? (['static', 'dynamic'] as const) : [random.content],
        categoryIds: random.scope === 'categories' ? random.categoryIds : undefined,
        favoriteIds: random.scope === 'favorites' ? favorites.map((item) => item.id) : undefined,
        avoidRepeat: random.avoidRepeat,
      };
      for (let attempt = 0; attempt < 3; attempt++) {
        const [item] = await wallpaperRepository.random(
          { ...query, contents: [...query.contents], excludeIds, recentIds },
          signal,
        );
        if (!item) {
          if (attempt === 0) throw new Error('empty');
          break;
        }
        if (attempt === 0 && current?.kind === 'catalog' && item.id === current.wallpaperId)
          return false;
        excludeIds.push(item.id);
        const candidate = catalogSource(item);
        if (
          !candidate ||
          (current && wallpaperSourceKey(candidate) === wallpaperSourceKey(current))
        )
          continue;
        try {
          if (await saveSource('app', candidate, signal, false, undefined, automatic)) return true;
        } catch (error) {
          if (signal.aborted) throw error;
        }
      }
      throw new Error('media');
    }, automatic);
  }

  function previousWallpaper(): Promise<boolean> {
    const index = state.value.historyIndex - 1;
    const previous = state.value.history[index];
    if (!previous || state.value.config.desktop.manager !== 'app') return Promise.resolve(false);
    return run((signal) => saveSource('app', previous, signal, false, index));
  }

  function clearHistory(): Promise<boolean> {
    return persist(() => ({ history: [], historyIndex: -1 }), scopeRequest.signal);
  }

  function setManager(on: boolean): Promise<boolean> {
    if (!on) {
      currentRequest?.abort();
      return updateConfig((config) => {
        config.desktop.manager = 'manual';
      });
    }
    const current = state.value.config.desktop.app.current;
    return current
      ? run((signal) => saveSource('app', current, signal, false, state.value.historyIndex))
      : nextWallpaper(false, true);
  }

  return {
    state,
    storage,
    scopeVersion,
    waitingForDailyDefault,
    randomSelectionIssue,
    active,
    lockScreen,
    loading,
    unavailable,
    read,
    restore,
    resetScope,
    refreshDefaultWallpaper,
    applySyncedWallpaper,
    resetToDaily,
    setWallpaper,
    applyCatalog,
    setEffects,
    previewEffects,
    previews,
    updateAppPreferences,
    setManager,
    toggleFavorite,
    nextWallpaper,
    previousWallpaper,
    clearHistory,
  };
});

export function useWallpaperScheduler(wallpaper: ReturnType<typeof useWallpaperStore>): void {
  const schedule = computed(() => {
    const { desktop } = wallpaper.state.config;
    const options = desktop.app.preferences;
    return desktop.manager === 'app' &&
      options.mode === 'random' &&
      options.schedule.enabled &&
      !wallpaper.randomSelectionIssue
      ? options.schedule.intervalMinutes * 60_000
      : 0;
  });
  watch(
    [schedule, () => wallpaper.scopeVersion],
    ([interval], _, onCleanup) => {
      if (!interval) return;
      let timer: ReturnType<typeof setTimeout> | undefined;
      let disposed = false;
      let running = false;
      let due = Date.now() + interval;
      function arm() {
        clearTimeout(timer);
        if (!disposed && !running && !document.hidden)
          timer = setTimeout(tick, Math.max(0, due - Date.now()));
      }
      async function tick() {
        if (disposed || running || document.hidden) return;
        running = true;
        try {
          await wallpaper.nextWallpaper(true);
        } catch (error) {
          if (!disposed)
            showToast(wallpaperError(error), { kind: 'warning', key: 'wallpaper-schedule' });
        } finally {
          running = false;
          due = Date.now() + interval;
          arm();
        }
      }
      document.addEventListener('visibilitychange', arm);
      arm();
      onCleanup(() => {
        disposed = true;
        clearTimeout(timer);
        document.removeEventListener('visibilitychange', arm);
      });
    },
    { immediate: true },
  );
}
