import type { ScopedStorage } from '@/core/storage/scopedStorage';
import {
  isRadioUuid,
  safeIconUrl,
  stationBitrate,
  type RadioCountry,
  type RadioStation,
} from './directory';
import { scopeKey, type RadioScope } from '../queue';
import { canStartStation } from './streamResolver';

const KEY = 'radio-directory-v1';
const TTL = 6 * 60 * 60 * 1000;
const LIMIT = 300;
interface Snapshot {
  scope: RadioScope;
  resolved: RadioScope;
  stations: RadioStation[];
  nextOffset: number | null;
  created: number;
}
function validScope(scope: RadioScope) {
  return (
    scope?.mode === 'auto' ||
    scope?.mode === 'global' ||
    (scope?.mode === 'country' && /^[A-Z]{2}$/.test(scope.countryCode))
  );
}
function fresh(time: number) {
  const age = Date.now() - time;
  return Number.isFinite(time) && age >= 0 && age < TTL;
}
// 仅保存展示字段。真正播放时仍通过 resolveStream 查询可用音源。
function metadata(station: RadioStation): RadioStation {
  return {
    uuid: station.uuid,
    name: station.name,
    countryCode: station.countryCode,
    iconUrl: safeIconUrl(station.iconUrl),
    codec: station.codec,
    bitrate: stationBitrate(station.bitrate),
    isHls: !!station.isHls,
    cachedPlayable: station.cachedPlayable ?? canStartStation(station),
  };
}
function valid(snapshot: Snapshot) {
  return (
    fresh(snapshot?.created) &&
    validScope(snapshot.scope) &&
    validScope(snapshot.resolved) &&
    (snapshot.nextOffset === null ||
      (Number.isSafeInteger(snapshot.nextOffset) && snapshot.nextOffset > 0)) &&
    Array.isArray(snapshot.stations) &&
    snapshot.stations.length > 0 &&
    snapshot.stations.length <= LIMIT &&
    snapshot.stations.every(
      (s) =>
        isRadioUuid(s?.uuid) &&
        typeof s.name === 'string' &&
        typeof s.cachedPlayable === 'boolean' &&
        (s.countryCode === null || /^[A-Z]{2}$/.test(s.countryCode)) &&
        (s.codec === undefined || typeof s.codec === 'string'),
    )
  );
}
export function directoryCache(storage: ScopedStorage) {
  let entries: Snapshot[] = [];
  let writes = Promise.resolve();
  const ready = storage
    .getJson<Snapshot[]>(KEY)
    .then((data) => {
      if (Array.isArray(data)) entries = data.filter(valid).slice(0, 4);
    })
    .catch(() => {});
  function persist(entry: Snapshot) {
    entries = [
      entry,
      ...entries.filter((s) => scopeKey(s.scope) !== scopeKey(entry.scope) && fresh(s.created)),
    ].slice(0, 4);
    const value = entries;
    writes = writes.then(() => storage.setJson(KEY, value)).catch(() => {});
    return writes;
  }
  return {
    async read(scope?: RadioScope) {
      await ready;
      const hit = entries.find(
        (s) => fresh(s.created) && (!scope || scopeKey(s.scope) === scopeKey(scope)),
      );
      if (!hit) return;
      return { ...hit, stations: hit.stations.map(metadata) };
    },
    activate(scope: RadioScope) {
      const entry = entries.find((s) => scopeKey(s.scope) === scopeKey(scope));
      if (entry && entries[0] !== entry) void persist(entry);
    },
    save(
      scope: RadioScope,
      resolved: RadioScope,
      stations: RadioStation[],
      nextOffset: number | null,
      created: number,
    ) {
      if (!stations.length || stations.length > LIMIT) return;
      const entry = { scope, resolved, stations: stations.map(metadata), nextOffset, created };
      return persist(entry);
    },
    async countries() {
      const value = await storage
        .getJson<{ created: number; items: RadioCountry[] }>(KEY + '-countries')
        .catch(() => null);
      return value &&
        fresh(value.created) &&
        Array.isArray(value.items) &&
        value.items.length &&
        value.items.every((c) => /^[A-Z]{2}$/.test(c?.code) && Number.isSafeInteger(c.stations))
        ? value.items
        : null;
    },
    saveCountries(items: RadioCountry[]) {
      if (items.length)
        return storage.setJson(KEY + '-countries', { created: Date.now(), items }).catch(() => {});
    },
  };
}
