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

type FileIdentity = Pick<RecentFile, 'name' | 'type' | 'size' | 'lastModified'> & {
  handle?: FileSystemFileHandle;
};

export function sameRecentMeta(left: FileIdentity, right: FileIdentity) {
  return (
    left.name === right.name &&
    left.type === right.type &&
    left.size === right.size &&
    left.lastModified === right.lastModified
  );
}

function metaKey(row: FileIdentity) {
  return `${row.name}\0${row.type}\0${row.size}\0${row.lastModified}`;
}

/** 优先比较文件句柄；缺少句柄或无法比较时返回 undefined，由元数据兜底。 */
async function compareHandles(
  left?: FileSystemFileHandle,
  right?: FileSystemFileHandle,
): Promise<boolean | undefined> {
  if (!left || !right) return undefined;
  if (left === right) return true;
  if (typeof left.isSameEntry !== 'function' || typeof right.isSameEntry !== 'function')
    return undefined;
  try {
    return await left.isSameEntry(right);
  } catch {
    return undefined;
  }
}

export async function sameRecentResource(left: FileIdentity, right: FileIdentity) {
  const sameHandle = await compareHandles(left.handle, right.handle);
  if (sameHandle !== undefined) return sameHandle;
  return sameRecentMeta(left, right);
}

/** 判断待记录文件是否与已有记录指向同一资源；有句柄时以句柄比较为准。 */
export async function recentResourceMatcher(
  input: Pick<LocalFile, 'file' | 'handle'>,
  rows: readonly RecentEntry[],
): Promise<(row: RecentEntry) => boolean> {
  const compared = new Map<string, boolean>();
  if (input.handle) {
    for (const row of rows) {
      const same = await compareHandles(input.handle, row.handle);
      if (same !== undefined) compared.set(row.id, same);
    }
  }
  return (row) => compared.get(row.id) ?? sameRecentMeta(row, input.file);
}

/** 同一资源只保留最新一条记录，兼容旧版本已经写入的重复条目。 */
export async function dedupeRecent(rows: RecentEntry[]): Promise<RecentEntry[]> {
  const kept: RecentEntry[] = [];
  const buckets = new Map<string, RecentEntry[]>();
  for (const row of [...rows].sort(newestFirst)) {
    const key = metaKey(row);
    const bucket = buckets.get(key) ?? [];
    let duplicate = false;
    for (const existing of bucket) {
      if (await sameRecentResource(row, existing)) {
        duplicate = true;
        break;
      }
    }
    if (duplicate) continue;
    kept.push(row);
    bucket.push(row);
    buckets.set(key, bucket);
  }
  return kept;
}

export function updateRecent(
  rows: RecentEntry[],
  row: RecentEntry,
  sameResource: (item: RecentEntry) => boolean = (item) => sameRecentMeta(item, row),
) {
  const matching = rows.filter((item) => item.id === row.id || sameResource(item));
  if (matching.some((item) => item.lastOpenedAt > row.lastOpenedAt)) return rows;
  const existing =
    matching.find((item) => item.id === row.id) ?? [...matching].sort(newestFirst)[0];
  const next = existing && existing.id !== row.id ? { ...row, id: existing.id } : row;
  return [next, ...rows.filter((item) => !matching.includes(item))]
    .sort(newestFirst)
    .slice(0, RECENT_LIMIT);
}

export function mergeRecent(rows: RecentEntry[], removed: readonly RecentEntry[]) {
  const known = new Set(rows.map(({ id }) => id));
  const resources = new Set(rows.map(metaKey));
  const added: RecentEntry[] = [];
  for (const row of [...removed].sort(newestFirst)) {
    if (rows.length + added.length >= RECENT_LIMIT) break;
    const key = metaKey(row);
    if (known.has(row.id) || resources.has(key)) continue;
    known.add(row.id);
    resources.add(key);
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
    const rows =
      (await withIndexedDbStore<RecentEntry[] | undefined>(
        'meowv-os-files',
        'recent',
        'readonly',
        (store) => store.get(this.key),
      )) ?? [];
    const sorted = [...rows].sort(newestFirst);
    const unique = await dedupeRecent(sorted);
    if (unique.length !== sorted.length) {
      // 清理旧版本留下的重复记录；仅当存储未被其他标签页改动时写回。
      await this.change((current) => {
        const currentSorted = [...current].sort(newestFirst);
        const unchanged =
          currentSorted.length === sorted.length &&
          currentSorted.every((row, index) => sameRecentEntry(row, sorted[index]!));
        return { rows: unchanged ? unique : current, result: undefined };
      }).catch(() => {});
    }
    return unique;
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
    // 读取失败时仍按元数据合并，不阻止记录。
    const existing = await this.list().catch(() => []);
    const sameResource = await recentResourceMatcher(input, existing);
    const update = (rows: RecentEntry[]) => ({
      rows: updateRecent(rows, record, sameResource),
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
