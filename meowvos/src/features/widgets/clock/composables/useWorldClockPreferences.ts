import { computed, inject, shallowRef, watch } from 'vue';
import { BOOT_RESULT_KEY } from '@/contracts/boot';
import type { ScopedStorage } from '@/core/storage/scopedStorage';
import { supportedTimeZone } from '@/shared/time/timeZones';
import { cityById, cityByZone } from '@/shared/time/timeZoneCities';
import type { ClockCity, WorldClockEntry } from '../types';

/**
 * 世界时钟的用户配置。
 *
 * 只保存城市 id 与时区，名称等静态信息由目录解析；
 * 读写走 `ScopedStorage`，与天气 App 共用同一套作用域与串行写入队列。
 */

export const WORLD_CLOCK_STORAGE_KEY = 'world-clock';
export const MAX_WORLD_CLOCK_CITIES = 24;

interface WorldClockPreferences {
  version: 1;
  cities: WorldClockEntry[];
}

const DEFAULT_CITY_IDS = ['tokyo', 'london', 'new-york'];
const writes = new WeakMap<ScopedStorage, Promise<void>>();

function defaultEntries(): WorldClockEntry[] {
  return DEFAULT_CITY_IDS.flatMap((id) => {
    const city = cityById(id);
    return city ? [{ id: city.id, timezone: city.timezone }] : [];
  });
}

/**
 * 校验存储内容。
 *
 * 记录缺失（首次打开或已被清除）时给出默认城市；
 * 结构损坏、时区无效、重复时区都按条过滤，保持用户原有顺序。
 */
export function restoreWorldClockPreferences(raw: unknown): WorldClockEntry[] {
  if (raw == null) return defaultEntries();
  const value = typeof raw === 'object' ? (raw as Partial<WorldClockPreferences>) : undefined;
  if (value?.version !== 1 || !Array.isArray(value.cities)) return defaultEntries();

  const seen = new Set<string>();
  const entries: WorldClockEntry[] = [];
  for (const item of value.cities) {
    if (!item || typeof item !== 'object') continue;
    const candidate = item as Partial<WorldClockEntry>;
    const savedZone = supportedTimeZone(candidate.timezone);
    if (!savedZone) continue;
    const city = cityByZone(savedZone);
    const timezone = city?.timezone ?? savedZone;
    if (seen.has(timezone)) continue;
    seen.add(timezone);
    entries.push({ id: city?.id ?? `zone:${timezone}`, timezone });
    if (entries.length >= MAX_WORLD_CLOCK_CITIES) break;
  }
  return entries;
}

export function entryFor(city: ClockCity): WorldClockEntry {
  return { id: city.id, timezone: city.timezone };
}

export function useWorldClockPreferences() {
  const boot = inject(BOOT_RESULT_KEY, undefined);
  const storage = computed(() => boot?.scopeStorage.value ?? null);
  const entries = shallowRef<WorldClockEntry[]>(defaultEntries());
  const ready = shallowRef(false);
  const saveFailed = shallowRef(false);
  const full = computed(() => entries.value.length >= MAX_WORLD_CLOCK_CITIES);

  watch(
    storage,
    async (target, _, onCleanup) => {
      let current = true;
      onCleanup(() => {
        current = false;
      });
      ready.value = false;
      saveFailed.value = false;
      if (target) await writes.get(target);
      const stored = target
        ? await target.getJson<unknown>(WORLD_CLOCK_STORAGE_KEY).catch(() => null)
        : null;
      if (!current) return;
      entries.value = restoreWorldClockPreferences(stored);
      ready.value = true;
    },
    { immediate: true },
  );

  function apply(next: WorldClockEntry[]): void {
    entries.value = next;
    const target = storage.value;
    if (!target) return;
    saveFailed.value = false;
    const record: WorldClockPreferences = { version: 1, cities: next };
    const write = (writes.get(target) ?? Promise.resolve())
      .then(() => target.setJson(WORLD_CLOCK_STORAGE_KEY, record))
      .catch(() => {
        if (target === storage.value && entries.value === next) saveFailed.value = true;
      });
    writes.set(target, write);
  }

  /** 添加城市；时区已存在或已达上限时不做改动。 */
  function addCity(city: ClockCity): boolean {
    const current = entries.value;
    if (current.some(({ timezone }) => timezone === city.timezone)) return false;
    if (current.length >= MAX_WORLD_CLOCK_CITIES) return false;
    apply([...current, entryFor(city)]);
    return true;
  }

  function removeCity(id: string): void {
    const next = entries.value.filter((entry) => entry.id !== id);
    if (next.length !== entries.value.length) apply(next);
  }

  /** 把城市移动到目标下标；越界与原地不动都直接忽略。 */
  function moveCity(id: string, index: number): void {
    const current = entries.value;
    const from = current.findIndex((entry) => entry.id === id);
    const to = Math.min(Math.max(index, 0), current.length - 1);
    if (from < 0 || from === to) return;
    const next = [...current];
    next.splice(to, 0, next.splice(from, 1)[0]!);
    apply(next);
  }

  /** 上移/下移一位；键盘与右键菜单共用。 */
  function shiftCity(id: string, offset: number): void {
    const from = entries.value.findIndex((entry) => entry.id === id);
    if (from >= 0) moveCity(id, from + offset);
  }

  return { entries, ready, saveFailed, full, addCity, removeCity, moveCity, shiftCity };
}
