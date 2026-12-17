import { eraseDocuments } from './documentStore';
import { withIndexedDbStore } from '@/core/storage/indexedDbStore';
import type { ScopedStorage } from '@/core/storage/scopedStorage';
import { RecentFiles } from './recent';

export const shelfDb = 'meowv-os-books';
export const paginationDb = 'meowv-os-pagination';
export const workspaceDb = 'meowv-os-markdown';

export function shelfRange(key: string) {
  return IDBKeyRange.bound([key], [key, []]);
}

/** 仅用于账号已删除后的本地清理。普通登出保留书架与授权记录，永不操作原文件。 */
export async function eraseLocalFileData(storage: ScopedStorage) {
  if (typeof indexedDB === 'undefined') return;
  const prefix = storage.keyOf('pagination:');
  await Promise.all([
    eraseDocuments(storage.keyOf('documents')),
    new RecentFiles(storage.keyOf('files')).remove(() => true),
    withIndexedDbStore(shelfDb, 'shelf', 'readwrite', (store) =>
      store.delete(shelfRange(storage.keyOf('books'))),
    ),
    withIndexedDbStore(paginationDb, 'indexes', 'readwrite', (store) =>
      store.delete(IDBKeyRange.bound(prefix, prefix + '\uffff')),
    ),
    withIndexedDbStore(workspaceDb, 'directories', 'readwrite', (store) =>
      store.delete(storage.keyOf('markdown-history')),
    ),
  ]);
}
