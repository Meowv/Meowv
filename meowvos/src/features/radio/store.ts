import { BOOT_RESULT_KEY } from '@/contracts/boot';
import { directoryCache } from './services/directoryCache';
import { hasInjectionContext, inject, computed, ref } from 'vue';
import { defineStore } from 'pinia';
import { useMediaStore } from '@/features/media';
import type { MediaItem } from '@/domain/media';
import {
  fetchCountries,
  fetchStation,
  countryName,
  fetchStations,
  localeRegion,
  type RadioCountry,
  type RadioStation,
} from './services/directory';
import { canStartStation, resolveStream } from './services/streamResolver';
import {
  emptyHistory,
  findStation,
  nextFromHistory,
  pickNext,
  previousFromHistory,
  recordPlayed,
  resolveAutoScope,
  scopeKey,
  stationIndex,
  type PlaybackHistory,
  type RadioOrder,
  type RadioScope,
} from './queue';

const PAGE_SIZE = 30;

function errorCodeOf(error: unknown): string {
  if (error && typeof error === 'object' && 'code' in error) {
    const code = (error as { code?: unknown }).code;
    if (typeof code === 'string' && code) return code;
  }
  if (error instanceof TypeError) return 'network';
  return 'source_unavailable';
}

export const useRadioStore = defineStore('radio', () => {
  const media = useMediaStore();
  const boot = hasInjectionContext() ? inject(BOOT_RESULT_KEY, null) : null;
  const cache = computed(() =>
    boot?.scopeStorage.value ? directoryCache(boot.scopeStorage.value) : null,
  );
  let restoreScope = true;
  let created = 0;
  const scope = ref<RadioScope>({ mode: 'auto' });
  const resolvedScope = ref<RadioScope>({ mode: 'global' });
  const countries = ref<RadioCountry[]>([]);
  const countriesLoading = ref(false);
  const countriesError = ref<string | undefined>();
  const stations = ref<RadioStation[]>([]);
  const nextOffset = ref<number | null>(0);
  const loading = ref(false);
  const error = ref<string | undefined>();
  const order = ref<RadioOrder>('sequential');
  const history = ref<PlaybackHistory>(emptyHistory());

  /** 播放上下文：切台/上一台只看这份快照，不受浏览范围变化影响。 */
  const playbackStations = ref<RadioStation[]>([]);
  const playbackScope = ref<string | null>(null);
  const playbackResolvedScope = ref<RadioScope>({ mode: 'global' });
  const playbackNextOffset = ref<number | null>(null);
  const metadata = new Map<string, RadioStation>();
  let contextGeneration = 0;

  let browse: AbortController | null = null;
  let sequence = 0;
  let directoryLoad: Promise<void> | null = null;
  let lastStation: RadioStation | null = null;

  const currentStation = computed<RadioStation | null>(() => {
    const item = media.sourceMemory.get('radio')?.item;
    if (!item) return null;
    return (
      findStation(playbackStations.value, item.id) ??
      findStation(stations.value, item.id) ??
      metadata.get(item.id) ??
      null
    );
  });

  const ownsSession = computed(() => media.item?.source === 'radio');
  const isPlaying = computed(() => ownsSession.value && media.phase === 'playing');

  function toItem(station: RadioStation): MediaItem {
    return {
      source: 'radio',
      id: station.uuid,
      title: station.name,
      subtitle: station.countryCode ? countryName(station.countryCode, 'zh') : undefined,
      artwork: station.iconUrl,
      live: true,
    };
  }

  function remember(station: RadioStation): void {
    metadata.delete(station.uuid);
    metadata.set(station.uuid, station);
    if (metadata.size > 150) metadata.delete(metadata.keys().next().value!);
  }

  function stationFor(uuid: string | null): RadioStation | null {
    return (
      findStation(playbackStations.value, uuid) ??
      findStation(stations.value, uuid) ??
      (uuid ? metadata.get(uuid) : null) ??
      null
    );
  }
  function mergeStations(existing: RadioStation[], incoming: RadioStation[]) {
    const seen = new Set(existing.map((station) => station.uuid));
    return [
      ...existing,
      ...incoming.filter((station) => {
        if (seen.has(station.uuid)) return false;
        seen.add(station.uuid);
        return true;
      }),
    ];
  }

  async function loadCountries(): Promise<void> {
    if (countries.value.length || countriesLoading.value) return;
    countriesLoading.value = true;
    countriesError.value = undefined;
    const controller = new AbortController();
    try {
      const directory = cache.value;
      const stored = await directory?.countries();
      const items = stored || (await fetchCountries(controller.signal));
      if (directory !== cache.value) return;
      countries.value = items;
      if (!stored) void directory?.saveCountries(items);
    } catch (failure) {
      countriesError.value = errorCodeOf(failure);
    } finally {
      countriesLoading.value = false;
    }
  }

  async function fetchPage(
    target: RadioScope,
    offset: number,
    controller: AbortController,
  ): Promise<void> {
    const page = await fetchStations({
      scope: target,
      offset,
      limit: PAGE_SIZE,
      signal: controller.signal,
    });
    if (controller.signal.aborted) return;
    stations.value = offset === 0 ? page.stations : mergeStations(stations.value, page.stations);
    nextOffset.value = page.nextOffset;
    if (!offset) created = Date.now();
    void cache.value?.save(scope.value, target, stations.value, page.nextOffset, created);
    if (playbackScope.value === scopeKey(target)) {
      playbackStations.value = mergeStations(playbackStations.value, page.stations);
      playbackNextOffset.value = page.nextOffset;
    }
  }

  function load(signal?: AbortSignal): Promise<void> {
    const task = loadDirectory(signal).finally(() => {
      if (directoryLoad === task) directoryLoad = null;
    });
    directoryLoad = task;
    return task;
  }

  function directoryScope(): RadioScope {
    const language = typeof navigator === 'undefined' ? 'zh-CN' : navigator.language;
    return scope.value.mode === 'auto' ? resolveAutoScope(localeRegion(language)) : scope.value;
  }

  async function loadDirectory(signal?: AbortSignal): Promise<void> {
    let target = directoryScope();
    browse?.abort();
    browse = new AbortController();
    const controller = browse;
    const request = ++sequence;
    const cancel = () => {
      controller.abort();
      if (request !== sequence) return;
      directoryLoad = null;
      loading.value = false;
    };
    signal?.addEventListener('abort', cancel, { once: true });
    resolvedScope.value = target;
    stations.value = [];
    nextOffset.value = 0;
    error.value = undefined;
    loading.value = true;
    try {
      if (cache.value) {
        const snapshot = await cache.value.read(restoreScope ? undefined : scope.value);
        if (controller.signal.aborted || request !== sequence) return;
        restoreScope = false;
        if (snapshot) {
          scope.value = snapshot.scope;
          target = directoryScope();
          if (scopeKey(snapshot.resolved) === scopeKey(target)) {
            resolvedScope.value = snapshot.resolved;
            cache.value.activate(snapshot.scope);
            stations.value = snapshot.stations;
            nextOffset.value = snapshot.nextOffset;
            created = snapshot.created;
            return;
          }
          resolvedScope.value = target;
        }
      }
      await fetchPage(target, 0, controller);
      if (controller.signal.aborted || request !== sequence) return;
      // 自动范围失败时回退全球；手动选择失败保持原范围，不偷偷切换。
      if (!stations.value.length && target.mode === 'country' && scope.value.mode === 'auto') {
        resolvedScope.value = { mode: 'global' };
        await fetchPage({ mode: 'global' }, 0, controller);
      }
    } catch (failure) {
      if (controller.signal.aborted || request !== sequence) return;
      // 自动范围请求失败时回退全球；手动选择失败保持原范围。
      if (scope.value.mode === 'auto' && target.mode === 'country') {
        try {
          resolvedScope.value = { mode: 'global' };
          await fetchPage({ mode: 'global' }, 0, controller);
          if (stations.value.length) return;
        } catch {
          // 回退也失败时保留原始错误。
        }
      }
      if (controller.signal.aborted || request !== sequence) return;
      error.value = errorCodeOf(failure);
    } finally {
      signal?.removeEventListener('abort', cancel);
      if (request === sequence) loading.value = false;
    }
  }

  async function loadMore(): Promise<void> {
    if (loading.value || nextOffset.value === null) return;
    error.value = undefined;
    browse?.abort();
    browse = new AbortController();
    const controller = browse;
    const request = sequence;
    loading.value = true;
    try {
      await fetchPage(resolvedScope.value, nextOffset.value, controller);
    } catch (failure) {
      if (controller.signal.aborted || request !== sequence) return;
      error.value = errorCodeOf(failure);
    } finally {
      if (request === sequence) loading.value = false;
    }
  }

  async function setScope(next: RadioScope): Promise<void> {
    restoreScope = false;
    scope.value = next;
    await load();
  }

  function setOrder(next: RadioOrder): void {
    order.value = next;
  }

  function selectStation(station: RadioStation): MediaItem {
    const key = scopeKey(resolvedScope.value);
    if (key !== playbackScope.value) history.value = emptyHistory();
    contextGeneration++;
    playbackScope.value = key;
    playbackResolvedScope.value = { ...resolvedScope.value };
    playbackStations.value = mergeStations(stations.value.slice(), [station]);
    playbackNextOffset.value = nextOffset.value;
    remember(station);
    return toItem(station);
  }

  async function playStation(station: RadioStation): Promise<void> {
    await media.play(selectStation(station));
  }

  async function playByUuid(uuid: string): Promise<void> {
    const station = stationFor(uuid);
    if (station) await playStation(station);
  }

  function historyStation(direction: 'next' | 'previous', uuid: string | null) {
    const successful = history.value.played[history.value.position] ?? null;
    if (uuid !== successful) return direction === 'previous' ? stationFor(successful) : null;
    return stationFor(
      direction === 'previous'
        ? previousFromHistory(history.value)
        : nextFromHistory(history.value),
    );
  }

  function pickNextStation(direction: 'next' | 'previous', uuid: string): RadioStation | null {
    if (direction === 'previous') {
      const known = historyStation('previous', uuid);
      if (known) return known;
      const index = stationIndex(playbackStations.value, uuid);
      return index > 0 ? playbackStations.value[index - 1]! : null;
    }
    const remembered = historyStation('next', uuid);
    if (remembered) return remembered;
    return pickNext(playbackStations.value, uuid, order.value, history.value);
  }

  media.registerAdapter('radio', {
    async prepareStart(signal, remembered) {
      if (lastStation && playbackScope.value) return toItem(lastStation);
      if (remembered && cache.value && restoreScope && !stations.value.length) {
        await (directoryLoad ?? load(signal));
        if (signal.aborted) return null;
      }
      if (remembered) {
        const station =
          findStation(stations.value, remembered.id) ??
          (await fetchStation(remembered.id, signal).catch(() => null));
        if (signal.aborted) return null;
        if (station && canStartStation(station)) {
          if (!stations.value.length && !loading.value) resolvedScope.value = directoryScope();
          return selectStation(station);
        }
      }
      if (!stations.value.length) {
        await (directoryLoad ?? load(signal));
        if (signal.aborted) return null;
        if (directoryLoad && loading.value) await directoryLoad;
      }
      if (signal.aborted) return null;
      let station = stations.value.find(canStartStation);
      // 第一页可能只有浏览器不支持的流，用目录的下一页补充候选。
      if (!station && nextOffset.value !== null && !error.value) {
        await loadMore();
        if (signal.aborted) return null;
        station = stations.value.find(canStartStation);
      }
      if (!station && error.value)
        throw Object.assign(new Error('stations'), { code: error.value });
      return station ? selectStation(station) : null;
    },
    onScopeChanged() {
      browse?.abort();
      sequence++;
      directoryLoad = null;
      loading.value = false;
      stations.value = [];
      nextOffset.value = 0;
      scope.value = { mode: 'auto' };
      restoreScope = true;
      metadata.clear();
      contextGeneration++;
      lastStation = null;
      playbackScope.value = null;
      playbackStations.value = [];
      playbackNextOffset.value = null;
      history.value = emptyHistory();
    },
    onSelected: (item) => {
      lastStation = stationFor(item.id);
    },
    capabilities: (item) => ({
      canPrevious:
        !!historyStation('previous', item.id) || stationIndex(playbackStations.value, item.id) > 0,
      canNext:
        !!historyStation('next', item.id) ||
        (order.value === 'shuffle'
          ? playbackStations.value.some((station) => station.uuid !== item.id)
          : stationIndex(playbackStations.value, item.id) < playbackStations.value.length - 1 ||
            playbackNextOffset.value !== null),
    }),
    resolve: async (item, signal) => {
      const station = stationFor(item.id);
      if (!station)
        throw Object.assign(new Error('station_missing'), { code: 'source_unavailable' });
      return resolveStream(station, signal);
    },
    previous: async (item) => {
      const station = pickNextStation('previous', item.id);
      return station ? toItem(station) : null;
    },
    next: async (item, signal) => {
      let station = pickNextStation('next', item.id);
      if (!station && order.value === 'sequential' && playbackNextOffset.value !== null) {
        const generation = contextGeneration;
        const target = playbackResolvedScope.value;
        const offset = playbackNextOffset.value;
        const page = await fetchStations({ scope: target, offset, limit: PAGE_SIZE, signal });
        if (signal.aborted || generation !== contextGeneration) return null;
        playbackStations.value = mergeStations(playbackStations.value, page.stations);
        playbackNextOffset.value = page.nextOffset;
        if (scopeKey(resolvedScope.value) === scopeKey(target)) {
          stations.value = mergeStations(stations.value, page.stations);
          nextOffset.value = page.nextOffset;
          void cache.value?.save(scope.value, target, stations.value, page.nextOffset, created);
        }
        station = pickNextStation('next', item.id);
      }
      return station ? toItem(station) : null;
    },
    onPlaying: (item) => {
      history.value = recordPlayed(history.value, item.id);
    },
  });

  return {
    scope,
    resolvedScope,
    countries,
    countriesLoading,
    countriesError,
    stations,
    nextOffset,
    loading,
    error,
    order,
    history,
    playbackScope,
    currentStation,
    ownsSession,
    isPlaying,
    load,
    loadMore,
    setScope,
    setOrder,
    loadCountries,
    playStation,
    playByUuid,
  };
});
