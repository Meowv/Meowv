import type { LocalFile, RecentFile } from '@/domain/file';
import { withIndexedDbStore } from '@/core/storage/indexedDbStore';
import { fileId } from './sessions';

export const RECENT_LIMIT = 50;
export function recentRecord(
  { file, handle, source }: LocalFile,
  appId: string,
  id = fileId(),
): RecentFile {
  const { name, type, size, lastModified } = file;
  return { id, name, type, size, lastModified, handle, source, appId, lastOpenedAt: Date.now() };
}
export function updateRecent(rows: RecentFile[], row: RecentFile) {
  return [row, ...rows.filter((item) => item.id !== row.id)].slice(0, RECENT_LIMIT);
}

export class RecentFiles {
  constructor(private key: string) {}
  async list(): Promise<RecentFile[]> {
    const rows = await withIndexedDbStore<RecentFile[] | undefined>(
      'meowv-os-files',
      'recent',
      'readonly',
      (store) => store.get(this.key),
    );
    return (rows ?? []).sort((a, b) => b.lastOpenedAt - a.lastOpenedAt);
  }
  private async change(edit: (rows: RecentFile[]) => RecentFile[]) {
    // 在一个读写事务内更新同一分区，避免多个标签页用过期快照覆盖彼此。
    await withIndexedDbStore('meowv-os-files', 'recent', 'readwrite', (store) => {
      const read = store.get(this.key);
      read.onsuccess = () => {
        try {
          const rows = edit(read.result ?? []);
          if (rows.length) store.put(rows, this.key);
          else store.delete(this.key);
        } catch {
          store.transaction.abort();
        }
      };
      return read;
    });
  }
  async remember(input: LocalFile, appId: string, id?: string) {
    const record = recentRecord(input, appId, id);
    try {
      await this.change((rows) => updateRecent(rows, record));
    } catch (error) {
      if (!record.handle) throw error;
      delete record.handle;
      await this.change((rows) => updateRecent(rows, record));
    }
  }
  remove(id?: string) {
    return this.change((rows) => (id ? rows.filter((row) => row.id !== id) : []));
  }
}
