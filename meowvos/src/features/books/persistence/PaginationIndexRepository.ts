import { paginationDb } from '@/core/files/localData';
import { withIndexedDbStore } from '@/core/storage/indexedDbStore';
export async function loadPaginationIndex(key: string, count: number) {
  const pages = await withIndexedDbStore<number[] | undefined>(
    paginationDb,
    'indexes',
    'readonly',
    (s) => s.get(key),
  ).catch(() => undefined);
  return pages?.length === count && pages.every((p) => Number.isInteger(p) && p >= 1)
    ? pages
    : null;
}
export async function savePaginationIndex(key: string, pages: readonly number[]) {
  await withIndexedDbStore(paginationDb, 'indexes', 'readwrite', (s) =>
    s.put([...pages], key),
  ).catch(() => {});
}
