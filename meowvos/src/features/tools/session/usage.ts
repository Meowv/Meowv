import { computed, inject, shallowRef } from 'vue';
import { BOOT_RESULT_KEY } from '@/contracts/boot';
import type { ScopedStorage } from '@/core/storage/scopedStorage';
import { catalog } from '../catalog';

export type ToolUsage = { favorites: string[]; recent: string[] };

const KEY = 'tools-usage';
const RECENT_LIMIT = 12;
const validIds = new Set(catalog.map((tool) => tool.id));

function pickIds(value: unknown, limit?: number): string[] {
  if (!Array.isArray(value)) return [];
  const ids = [
    ...new Set(value.filter((id): id is string => typeof id === 'string' && validIds.has(id))),
  ];
  return limit === undefined ? ids : ids.slice(0, limit);
}

function sanitize(saved: Partial<ToolUsage> | null): ToolUsage {
  return {
    favorites: pickIds(saved?.favorites),
    recent: pickIds(saved?.recent, RECENT_LIMIT),
  };
}

function createUsage(storage?: ScopedStorage) {
  const data = shallowRef<ToolUsage>({ favorites: [], recent: [] });
  const ready = Promise.resolve(storage?.getJson<Partial<ToolUsage>>(KEY))
    .then((saved) => {
      data.value = sanitize(saved ?? null);
    })
    .catch(() => {});
  let writes = Promise.resolve();

  function update(change: (previous: ToolUsage) => ToolUsage): Promise<void> {
    const run = writes.then(async () => {
      await ready;
      const next = change(data.value);
      data.value = next;
      await storage?.setJson(KEY, next);
    });
    writes = run.catch(() => {});
    return run;
  }
  return { data, ready, update };
}

const scopes = new WeakMap<ScopedStorage, ReturnType<typeof createUsage>>();

/** 最近使用与收藏跟随当前账号存储分区，不写 Cookie 或远程数据库。 */
export function useToolUsage() {
  const boot = inject(BOOT_RESULT_KEY, undefined);
  const temporary = createUsage();
  return computed(() => {
    const storage = boot?.scopeStorage.value;
    if (!storage) return temporary;
    let saved = scopes.get(storage);
    if (!saved) {
      saved = createUsage(storage);
      scopes.set(storage, saved);
    }
    return saved;
  });
}

export function recordRecent(usage: ToolUsage, id: string): ToolUsage {
  if (!validIds.has(id)) return usage;
  return {
    ...usage,
    recent: [id, ...usage.recent.filter((item) => item !== id)].slice(0, RECENT_LIMIT),
  };
}

export function toggleFavorite(usage: ToolUsage, id: string): ToolUsage {
  if (!validIds.has(id)) return usage;
  return {
    ...usage,
    favorites: usage.favorites.includes(id)
      ? usage.favorites.filter((item) => item !== id)
      : [...usage.favorites, id],
  };
}
