import { computed, inject, reactive, ref, shallowRef, watch } from 'vue';
import { getActivePinia } from 'pinia';
import { BOOT_RESULT_KEY } from '@/contracts/boot';
import { MemoryStorageAdapter } from '@/core/storage/storage';
import { ScopedStorage } from '@/core/storage/scopedStorage';
import { withWriteLock } from '@/core/storage/writeLock';
import { mergeWoodenFish, normalizeWoodenFish, type WoodenFishSynced } from '@/domain/woodenFish';
import { usePreferencesStore } from '@/features/preferences';
import { showToast } from '@/shared/composables/useToast';
import type { WidgetCardProps } from '../contract';

const STATS = 'woodenFish.stats.v1';
const PREFERENCES = 'woodenFish.preferences.v1';
const MAX_MUTED = 256;
type Stats = { version: 1; total: number; days: Record<string, number> };

export interface CounterSync {
  read: () => unknown;
  write: (value: WoodenFishSynced) => Promise<boolean> | boolean;
}

export function dateReader(timeZone?: string) {
  const options: Intl.DateTimeFormatOptions = { year: 'numeric', month: '2-digit', day: '2-digit' };
  let format: Intl.DateTimeFormat;
  try {
    format = new Intl.DateTimeFormat('sv-SE', { ...options, timeZone });
  } catch {
    format = new Intl.DateTimeFormat('sv-SE', options);
  }
  return (date = new Date()) => format.format(date);
}

function validCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}
function dayTime(day: string) {
  return Date.parse(day + 'T00:00:00Z');
}
export function readStats(raw: unknown, today: string): Stats {
  const stats: Stats = { version: 1, total: 0, days: {} };
  if (!raw || typeof raw !== 'object') return stats;
  const { version, total, days } = raw as Partial<Stats>;
  if (version !== 1) return stats;
  const now = dayTime(today);
  let sum = 0;
  if (days && typeof days === 'object') {
    for (const [day, count] of Object.entries(days)) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !validCount(count)) continue;
      const time = dayTime(day);
      // 切到更早的时区时，仍需保留原时区的次日数据。
      if (
        !Number.isFinite(time) ||
        time < now - 30 * 86400000 ||
        time > now + 2 * 86400000 ||
        new Date(time).toISOString().slice(0, 10) !== day
      )
        continue;
      stats.days[day] = count;
      sum = Math.min(Number.MAX_SAFE_INTEGER, sum + count);
    }
  }
  const keys = Object.keys(stats.days).sort();
  for (const key of keys.slice(0, Math.max(0, keys.length - 31))) delete stats.days[key];
  stats.total = Math.max(validCount(total) ? total : 0, sum);
  return stats;
}

function canonicalFish(value: WoodenFishSynced): string {
  return JSON.stringify([
    value.version,
    value.total,
    Object.keys(value.days)
      .sort()
      .map((day) => [day, value.days[day]]),
    [...value.muted].sort(),
  ]);
}

export function createCounter(
  storage: ScopedStorage | undefined,
  report: () => void,
  syncAdapter?: CounterSync,
) {
  const base = shallowRef<Stats>({ version: 1, total: 0, days: {} });
  const pending = reactive(new Map<string, number>());
  const muted = shallowRef<string[]>([]);
  const changes = reactive(new Map<string, boolean>());
  const total = computed(() =>
    Math.min(
      Number.MAX_SAFE_INTEGER,
      base.value.total + [...pending.values()].reduce((a, b) => a + b, 0),
    ),
  );
  const count = (day: string) =>
    Math.min(Number.MAX_SAFE_INTEGER, (base.value.days[day] ?? 0) + (pending.get(day) ?? 0));
  const silent = (key: string) => changes.get(key) ?? muted.value.includes(key);
  let loaded = false;
  let users = 0,
    warned = false;
  let today = dateReader()();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let firstDirty = 0,
    lastWrite = 0;
  let queue: Promise<void> = Promise.resolve();
  function warn() {
    if (users && !warned) {
      warned = true;
      report();
    }
  }
  function schedule() {
    const now = Date.now();
    if (!firstDirty) firstDirty = now;
    clearTimeout(timer);
    const deadline = Math.max(lastWrite + 1000, Math.min(firstDirty + 1000, now + 300));
    timer = setTimeout(flush, Math.max(0, deadline - now));
  }
  function strike(day: string) {
    today = day;
    if (total.value === Number.MAX_SAFE_INTEGER) return;
    pending.set(day, (pending.get(day) ?? 0) + 1);
    schedule();
  }
  function toggle(key: string) {
    changes.set(key, !silent(key));
    void sync(false, true);
  }

  async function pushSynced(): Promise<void> {
    if (!syncAdapter) return;
    const payload: WoodenFishSynced = {
      version: 1,
      total: base.value.total,
      days: { ...base.value.days },
      muted: [...muted.value],
    };
    if (payload.total === 0 && !Object.keys(payload.days).length && !payload.muted.length) return;
    const current = normalizeWoodenFish(syncAdapter.read());
    if (current && canonicalFish(current) === canonicalFish(payload)) return;
    try {
      await syncAdapter.write(payload);
    } catch {
      // 同步失败不阻塞本地计数，下次 flush 再试。
    }
  }

  // 锁内重读并只追加本页的增量。异步写入期间的新敲击留给下一批。
  async function merge(reload: boolean, preferencesOnly: boolean) {
    if (!storage) {
      if (pending.size || changes.size) warn();
      return;
    }
    reload ||= !loaded;
    const target = storage;
    const synced = normalizeWoodenFish(syncAdapter?.read());
    await withWriteLock(target.keyOf(STATS), async () => {
      if (reload || (pending.size && !preferencesOnly)) {
        const stored = readStats(await target.getJson(STATS), today);
        const merged = synced ? readStats(mergeWoodenFish(stored, synced), today) : stored;
        const stats =
          merged.total !== stored.total ||
          JSON.stringify(merged.days) !== JSON.stringify(stored.days)
            ? merged
            : stored;
        base.value = stats;
        const batch = new Map(preferencesOnly ? undefined : pending);
        if (batch.size || stats !== stored) {
          const next = { ...stats, days: { ...stats.days } };
          for (const [day, n] of batch) {
            next.total = Math.min(Number.MAX_SAFE_INTEGER, next.total + n);
            next.days[day] = Math.min(Number.MAX_SAFE_INTEGER, (next.days[day] ?? 0) + n);
          }
          lastWrite = Date.now();
          const saved = readStats(next, today);
          await target.setJson(STATS, saved);
          base.value = saved;
          for (const [day, n] of batch) {
            const rest = (pending.get(day) ?? 0) - n;
            if (rest) pending.set(day, rest);
            else pending.delete(day);
          }
        }
      }
      if (reload || changes.size) {
        const stored = await target.getJson<{ muted?: unknown }>(PREFERENCES);
        const storedIds = new Set<string>(
          Array.isArray(stored?.muted)
            ? stored.muted.filter((v): v is string => typeof v === 'string').slice(-MAX_MUTED)
            : [],
        );
        const next = new Set<string>([...storedIds, ...(synced?.muted ?? [])]);
        const edits = new Map(changes);
        for (const [id, off] of edits) {
          if (off) next.add(id);
          else next.delete(id);
        }
        const ids = [...next].slice(-MAX_MUTED);
        if (
          edits.size ||
          ids.length !== storedIds.size ||
          ids.some((id) => !storedIds.has(id))
        ) {
          await target.setJson(PREFERENCES, { version: 1, muted: ids });
        }
        muted.value = ids;
        for (const [id, off] of edits) if (changes.get(id) === off) changes.delete(id);
      }
      loaded = true;
      warned = false;
    });
    await pushSynced();
  }
  function sync(reload: boolean, preferencesOnly = false) {
    queue = queue
      .then(() => merge(reload, preferencesOnly))
      .catch(() => {
        loaded = false;
        warn();
        if (users) {
          clearTimeout(timer);
          timer = setTimeout(() => sync(true), 3000);
        }
      });
    return queue;
  }
  function flush() {
    clearTimeout(timer);
    firstDirty = 0;
    return sync(false);
  }
  function onStorage(event: StorageEvent) {
    if (event.key === storage?.keyOf(STATS) || event.key === storage?.keyOf(PREFERENCES))
      void sync(true);
  }
  function onVisibility() {
    if (document.hidden) void flush();
  }
  function attach() {
    if (++users === 1) {
      void sync(true);
      window.addEventListener('storage', onStorage);
      window.addEventListener('pagehide', flush);
      document.addEventListener('visibilitychange', onVisibility);
    }
    return () => {
      if (--users) return;
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('pagehide', flush);
      document.removeEventListener('visibilitychange', onVisibility);
      void flush();
    };
  }
  return { attach, flush, refresh: () => sync(true), total, count, strike, silent, toggle };
}

const counters = new WeakMap<ScopedStorage, ReturnType<typeof createCounter>>();
// 持久化分区不可用时，仅在同一次启动的当前账号会话内共享临时计数。
const temporary = new WeakMap<object, { scope: number; storage: ScopedStorage }>();
function temporaryStorage(boot: object, scope: number) {
  const current = temporary.get(boot);
  if (current?.scope === scope) return current.storage;
  const storage = new ScopedStorage(new MemoryStorageAdapter(), {
    serverOrigin: location.origin,
    userId: null,
  });
  temporary.set(boot, { scope, storage });
  return storage;
}
export function useWoodenFishCounter(props: WidgetCardProps) {
  const boot = inject(BOOT_RESULT_KEY, undefined);
  const t = props.t;
  const warn = () =>
    showToast(t('widget.woodenFish.unsaved'), { kind: 'warning', key: 'wooden-fish-save' });
  // 仅在有 Pinia 的应用环境里接入偏好同步；单测等无 store 场景保持纯本地。
  const settings = getActivePinia() ? usePreferencesStore() : undefined;
  const syncAdapter: CounterSync | undefined = settings
    ? {
        read: () => settings.readExtra('woodenFish'),
        write: (value) => settings.writeExtra('woodenFish', value),
      }
    : undefined;
  const counter = computed(() => {
    const storage =
      boot && (boot.scopeStorage.value ?? temporaryStorage(boot, boot.scopeKey.value));
    if (!storage) return createCounter(undefined, warn);
    let current = counters.get(storage);
    if (!current) {
      current = createCounter(storage, warn, syncAdapter);
      counters.set(storage, current);
    }
    return current;
  });
  if (settings) {
    watch(
      () =>
        [
          JSON.stringify(settings.readExtra('woodenFish')),
          settings.preferenceSyncing,
          settings.preferencePending,
          settings.preferenceConflict !== null,
        ] as const,
      ([, syncing, pending, conflict]) => {
        if (syncing || pending || conflict) return;
        void counter.value.refresh();
      },
    );
  }
  let storageWarning = false;
  const key = computed(() => (props.surface ?? 'desktop') + ':' + props.item.id);
  const readDay = computed(() => dateReader(props.timeZone));
  const day = ref(readDay.value());
  watch(counter, (value, _, cleanup) => cleanup(value.attach()), {
    immediate: true,
    flush: 'sync',
  });
  watch(
    readDay,
    (read, _, cleanup) => {
      let timer: ReturnType<typeof setTimeout>;
      function update() {
        clearTimeout(timer);
        day.value = read();
        if (!document.hidden) timer = setTimeout(update, 60000 - (Date.now() % 60000));
      }
      update();
      document.addEventListener('visibilitychange', update);
      window.addEventListener('pageshow', update);
      cleanup(() => {
        clearTimeout(timer);
        document.removeEventListener('visibilitychange', update);
        window.removeEventListener('pageshow', update);
      });
    },
    { immediate: true },
  );
  return {
    today: computed(() => counter.value.count(day.value)),
    total: computed(() => counter.value.total.value),
    muted: computed(() => counter.value.silent(key.value)),
    toggle: () => counter.value.toggle(key.value),
    strike() {
      day.value = readDay.value();
      counter.value.strike(day.value);
      if (
        boot &&
        (!boot.scopeStorage.value || boot.storageStatus?.value === 'unavailable') &&
        !storageWarning
      ) {
        storageWarning = true;
        warn();
      }
    },
  };
}
