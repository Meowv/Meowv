import type { ScopedStorage } from '@/core/storage/scopedStorage';
import { RecentFiles } from './recent';

/** 仅用于账号已删除后的本地清理。普通登出保留本地文件记录，永不操作原文件。 */
export async function eraseLocalFileData(storage: ScopedStorage) {
  if (typeof indexedDB === 'undefined') return;
  await new RecentFiles(storage.keyOf('files')).remove(() => true);
}
