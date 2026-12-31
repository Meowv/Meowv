import { computed, inject, ref, shallowRef, watch, type Ref } from 'vue';
import { BOOT_RESULT_KEY } from '@/contracts/boot';
import type { ScopedStorage } from '@/core/storage/scopedStorage';
import { actionId, actionLabel } from './actionIds';
import { catalog } from '../catalog';

export type RecentTool = { toolId: string; actionId?: string; lastUsedAt: number };
export type ToolUsage = { favorites: string[]; recent: RecentTool[] };
export function entryKey(id: string, action = '') {
  return action ? id + ':' + (actionId(id, action) ?? action) : id;
}
export function resolveEntry(key: string) {
  const [id, action = ''] = key.split(':');
  const tool = catalog.find((t) => t.id === id);
  const stable = actionId(id, action);
  if (!tool || stable === undefined || key !== (action ? id + ':' + action : id)) return;
  return { tool, action: actionLabel(id, stable), actionId: stable, key: entryKey(id, stable) };
}

const KEY = 'tools-usage';
const RECENT_LIMIT = 12;
export function sanitize(saved: Partial<ToolUsage> | null): ToolUsage {
  const favorites = Array.isArray(saved?.favorites)
    ? [
        ...new Set(
          saved.favorites.flatMap((k) => {
            const row = typeof k === 'string' ? resolveEntry(k) : undefined;
            return row ? [row.key] : [];
          }),
        ),
      ]
    : [];
  const recent: RecentTool[] = [];
  if (Array.isArray(saved?.recent))
    for (const raw of saved.recent) {
      // 旧记录仅有工具 ID，没有使用时间。
      const row = typeof raw === 'string' ? { toolId: raw, lastUsedAt: 0, actionId: '' } : raw;
      if (
        !row ||
        typeof row.toolId !== 'string' ||
        (row.actionId !== undefined && typeof row.actionId !== 'string') ||
        !Number.isSafeInteger(row.lastUsedAt) ||
        row.lastUsedAt < 0 ||
        row.lastUsedAt > 8640000000000000
      )
        continue;
      const entry = resolveEntry(entryKey(row.toolId, row.actionId));
      if (entry && !recent.some((r) => entryKey(r.toolId, r.actionId) === entry.key))
        recent.push({
          toolId: entry.tool.id,
          actionId: entry.actionId,
          lastUsedAt: row.lastUsedAt,
        });
      if (recent.length >= RECENT_LIMIT) break;
    }
  return { favorites, recent };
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

const VIEW_MODE_KEY = 'tools-view-mode';
export type ToolViewMode = 'card' | 'list';

/** 卡片/列表展示偏好按账号作用域持久化，独立于收藏与最近使用数据。 */
export function useToolViewMode(): Ref<ToolViewMode> {
  const boot = inject(BOOT_RESULT_KEY, undefined);
  const storage = computed(() => boot?.scopeStorage.value ?? null);
  const mode = ref<ToolViewMode>('card');
  let ready = false;
  let edits = 0;
  let writes = Promise.resolve();

  function persist(target: ScopedStorage, value: ToolViewMode): void {
    writes = writes.then(() => target.setJson(VIEW_MODE_KEY, value)).catch(() => {});
  }

  watch(
    storage,
    async (target, _, onCleanup) => {
      let current = true;
      onCleanup(() => {
        current = false;
      });
      ready = false;
      const startEdits = edits;
      mode.value = 'card';
      const saved = target ? await target.getJson<unknown>(VIEW_MODE_KEY).catch(() => null) : null;
      if (!current) return;
      // 加载期间用户已手动切换时，以用户选择为准并补写。
      if (edits === startEdits && (saved === 'card' || saved === 'list')) {
        mode.value = saved;
        ready = true;
      } else {
        ready = true;
        if (target) persist(target, mode.value);
      }
    },
    { immediate: true },
  );

  watch(mode, (next) => {
    edits++;
    if (!ready || !storage.value) return;
    persist(storage.value, next);
  });

  return mode;
}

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

export function recordRecent(
  usage: ToolUsage,
  id: string,
  action = '',
  now = Date.now(),
): ToolUsage {
  const key = entryKey(id, action);
  if (!resolveEntry(key)) return usage;
  return {
    ...usage,
    recent: [
      { toolId: id, actionId: actionId(id, action), lastUsedAt: now },
      ...usage.recent.filter((r) => entryKey(r.toolId, r.actionId) !== key),
    ].slice(0, RECENT_LIMIT),
  };
}

export function toggleFavorite(usage: ToolUsage, id: string): ToolUsage {
  const entry = resolveEntry(id);
  if (!entry) return usage;
  id = entry.key;
  return {
    ...usage,
    favorites: usage.favorites.includes(id)
      ? usage.favorites.filter((item) => item !== id)
      : [...usage.favorites, id],
  };
}
