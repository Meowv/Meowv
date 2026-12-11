import { computed, ref } from 'vue';
import { defineStore } from 'pinia';
import { useMediaStore } from '@/features/media';
import type { MediaItem } from '@/domain/media';
import {
  fetchCountries,
  fetchStations,
  localeRegion,
  type RadioCountry,
  type RadioStation,
} from './services/directory';
import { resolveStream } from './services/streamResolver';
import {
  currentUuid,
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

  let browse: AbortController | null = null;
  let sequence = 0;

  const currentStation = computed<RadioStation | null>(() => {
    const item = media.item;
    if (!item || item.source !== 'radio') return null;
    return findStation(playbackStations.value, item.id) ?? findStation(stations.value, item.id);
  });

  const playing = computed(() => media.item?.source === 'radio');

  function toItem(station: RadioStation): MediaItem {
    return {
      source: 'radio',
      id: station.uuid,
      title: station.name,
      subtitle: [station.countryCode, station.codec].filter(Boolean).join(' · '),
      artwork: station.iconUrl,
      live: true,
    };
  }

  function remember(station: RadioStation): void {
    if (!playbackStations.value.some((entry) => entry.uuid === station.uuid))
      playbackStations.value = [station, ...playbackStations.value];
    const known = stations.value.findIndex((entry) => entry.uuid === station.uuid);
    if (known >= 0) stations.value[known] = { ...stations.value[known], ...station };
  }

  function stationFor(uuid: string | null): RadioStation | null {
    return findStation(playbackStations.value, uuid) ?? findStation(stations.value, uuid) ?? null;
  }

  async function loadCountries(): Promise<void> {
    if (countries.value.length || countriesLoading.value) return;
    countriesLoading.value = true;
    countriesError.value = undefined;
    const controller = new AbortController();
    try {
      countries.value = await fetchCountries(controller.signal);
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
    const seen = new Set(stations.value.map((station) => station.uuid));
    stations.value =
      offset === 0
        ? page.stations
        : [...stations.value, ...page.stations.filter((station) => !seen.has(station.uuid))];
    nextOffset.value = page.nextOffset;
  }

  async function load(): Promise<void> {
    const language = typeof navigator === 'undefined' ? 'zh-CN' : navigator.language;
    const target =
      scope.value.mode === 'auto' ? resolveAutoScope(localeRegion(language)) : scope.value;
    browse?.abort();
    browse = new AbortController();
    const controller = browse;
    const request = ++sequence;
    resolvedScope.value = target;
    stations.value = [];
    nextOffset.value = 0;
    error.value = undefined;
    loading.value = true;
    try {
      await fetchPage(target, 0, controller);
      if (request !== sequence) return;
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
      error.value = errorCodeOf(failure);
    } finally {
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
    scope.value = next;
    await load();
  }

  function setOrder(next: RadioOrder): void {
    order.value = next;
  }

  async function playStation(station: RadioStation): Promise<void> {
    remember(station);
    playbackScope.value = scopeKey(resolvedScope.value);
    await media.play(toItem(station));
  }

  async function playByUuid(uuid: string): Promise<void> {
    const station = stationFor(uuid);
    if (station) await playStation(station);
  }

  function pickNextStation(direction: 'next' | 'previous'): RadioStation | null {
    const uuid = currentUuid(history.value) ?? media.item?.id ?? null;
    if (direction === 'previous') {
      const previous = previousFromHistory(history.value);
      const known = stationFor(previous);
      if (known) return known;
      const index = stationIndex(playbackStations.value, uuid);
      return index > 0 ? playbackStations.value[index - 1]! : null;
    }
    const forward = nextFromHistory(history.value);
    const remembered = stationFor(forward);
    if (remembered) return remembered;
    return pickNext(playbackStations.value, uuid, order.value, history.value);
  }

  media.registerAdapter('radio', {
    resolve: async (item, signal) => {
      const station = stationFor(item.id);
      if (!station)
        throw Object.assign(new Error('station_missing'), { code: 'source_unavailable' });
      return resolveStream(station, signal);
    },
    previous: async () => {
      const station = pickNextStation('previous');
      return station ? toItem(station) : null;
    },
    next: async () => {
      const station = pickNextStation('next');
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
    playing,
    load,
    loadMore,
    setScope,
    setOrder,
    loadCountries,
    playStation,
    playByUuid,
  };
});
