import type { LocalFile, RecentFile } from '@/domain/file';
import { withIndexedDbStore } from '@/core/storage/indexedDbStore';
import { fileId } from './sessions';

export const RECENT_LIMIT = 50;
export type RecentEntry = RecentFile & { stamp?: string };
const newestFirst = (a: RecentEntry, b: RecentEntry) => b.lastOpenedAt - a.lastOpenedAt;

export function recentRecord(
  { file, handle, source }: LocalFile,
  appId: string,
  id = fileId(),
): RecentEntry {
  const { name, type, size, lastModified } = file;
  return {
    id,
    name,
    type,
    size,
    lastModified,
    handle,
    source,
    appId,
    lastOpenedAt: Date.now(),
    stamp: fileId(),
  };
}

export function sameRecentEntry(left: RecentEntry, right: RecentEntry) {
  if (left.id !== right.id) return false;
  if (left.stamp || right.stamp) return left.stamp === right.stamp;
  // 旧记录没有写入代次；仅比较已有元数据，不用文件名猜测不同文件的身份。
  return (
    left.appId === right.appId &&
    left.lastOpenedAt === right.lastOpenedAt &&
    left.lastModified === right.lastModified &&
    left.name === right.name &&
    left.size === right.size &&
    left.type === right.type &&
    left.source === right.source &&
    !!left.handle === !!right.handle
  );
}
export function updateRecent(rows: RecentEntry[], row: RecentEntry) {
  if (rows.some((current) => current.id === row.id && current.lastOpenedAt > row.lastOpenedAt))
    return rows;
  return [row, ...rows.filter((item) => item.id !== row.id)]
    .sort(newestFirst)
    .slice(0, RECENT_LIMIT);
}

export function mergeRecent(rows: RecentEntry[], removed: readonly RecentEntry[]) {
  const known = new Set(rows.map(({ id }) => id));
  const added: RecentEntry[] = [];
  for (const row of [...removed].sort(newestFirst)) {
    if (rows.length + added.length >= RECENT_LIMIT) break;
    if (known.has(row.id)) continue;
    known.add(row.id);
    added.push(row);
  }
  return {
    rows: added.length ? [...rows, ...added].sort(newestFirst) : rows,
    result: added.length,
  };
}

export class RecentFiles {
  constructor(private key: string) {}
  async list(): Promise<RecentEntry[]> {
    const rows = await withIndexedDbStore<RecentEntry[] | undefined>(
      'meowv-os-files',
      'recent',
      'readonly',
      (store) => store.get(this.key),
    );
    return (rows ?? []).sort(newestFirst);
  }
  private async change<T>(
    edit: (rows: RecentEntry[]) => { rows: RecentEntry[]; result: T },
  ): Promise<T> {
    // 在一个读写事务内更新同一分区，避免多个标签页用过期快照覆盖彼此。
    let result!: T;
    let failure: unknown;
    try {
      await withIndexedDbStore('meowv-os-files', 'recent', 'readwrite', (store) => {
        const read = store.get(this.key);
        read.onsuccess = () => {
          try {
            const previous: RecentEntry[] = read.result ?? [];
            const next = edit(previous);
            result = next.result;
            if (next.rows === previous) return;
            if (next.rows.length) store.put(next.rows, this.key);
            else store.delete(this.key);
          } catch (error) {
            failure = error;
            store.transaction.abort();
          }
        };
        return read;
      });
    } catch (error) {
      throw failure ?? error;
    }
    return result;
  }
  async remember(input: LocalFile, appId: string, id?: string) {
    const record = recentRecord(input, appId, id);
    const update = (rows: RecentEntry[]) => ({
      rows: updateRecent(rows, record),
      result: undefined,
    });
    try {
      await this.change(update);
    } catch (error) {
      if (!record.handle) throw error;
      delete record.handle;
      await this.change(update);
    }
  }
  remove(matches: (row: RecentEntry) => boolean, check?: () => void) {
    return this.change((rows) => {
      check?.();
      const removed: RecentEntry[] = [],
        kept: RecentEntry[] = [];
      for (const row of rows) (matches(row) ? removed : kept).push(row);
      return { rows: removed.length ? kept : rows, result: removed };
    });
  }
  restore(removed: readonly RecentEntry[], check?: () => void) {
    return this.change((rows) => {
      check?.();
      return mergeRecent(rows, removed);
    });
  }
  discardHandle(expected: RecentEntry, check?: () => void) {
    return this.change((rows) => {
      check?.();
      const index = rows.findIndex((row) => sameRecentEntry(row, expected) && row.handle);
      if (index < 0) return { rows, result: undefined };
      const next = [...rows];
      next[index] = { ...rows[index]!, handle: undefined, stamp: fileId() };
      return { rows: next, result: undefined };
    });
  }
}
