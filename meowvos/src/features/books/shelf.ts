import { defaultT } from '@/i18n';
import { shelfDb, shelfRange } from '@/core/files/localData';
import { computed, inject, shallowRef, watch, onScopeDispose } from 'vue';
import { fileId } from '@/core/files/sessions';
import { defineStore } from 'pinia';
import { BOOT_RESULT_KEY } from '@/contracts/boot';
import { withIndexedDbStore } from '@/core/storage/indexedDbStore';
import { showToast } from '@/shared/composables/useToast';
import { BOOK_FORMATS, type BookLocator, type BookFormat } from './types/reader';

export interface Book {
  id: string;
  title: string;
  author: string;
  format: BookFormat;
  builtin?: string;
  cover?: Blob;
  handle?: FileSystemFileHandle;
  added: number;
  opened: number;
  progress: number;
  locator?: BookLocator;
  revision: string;
}

function validBook(value: unknown): value is Book {
  if (!value || typeof value !== 'object') return false;
  const item = value as Book;
  return (
    typeof item.id === 'string' &&
    typeof item.title === 'string' &&
    typeof item.author === 'string' &&
    BOOK_FORMATS.includes(item.format) &&
    typeof item.revision === 'string' &&
    Number.isFinite(item.opened) &&
    Number.isFinite(item.added) &&
    Number.isFinite(item.progress) &&
    (!item.cover || item.cover instanceof Blob) &&
    (!item.handle || item.handle.kind === 'file') &&
    (!item.locator ||
      (item.locator.kind === 'fixed'
        ? Number.isInteger(item.locator.pageNumber)
        : item.locator.kind === 'reflowable' &&
          Number.isInteger(item.locator.sectionIndex) &&
          Number.isFinite(item.locator.progression)))
  );
}

const useLibrary = defineStore('books', () => {
  const rows = shallowRef<Book[]>([]);
  let scope: string | undefined;
  let generation = 0,
    consumers = 0;
  function attach() {
    consumers++;
    return () => {
      if (--consumers === 0) {
        bind();
        rows.value = [];
      }
    };
  }
  let pending = Promise.resolve();
  let ready = Promise.resolve();
  const warn = () =>
    showToast(defaultT('books.shelfError'), { kind: 'warning', key: 'books-storage' });
  function bind(key?: string) {
    if (scope === key) return;
    scope = key;
    rows.value = [];
    const version = ++generation;
    ready = pending;
    if (!key) return;
    ready = pending
      .then(() =>
        withIndexedDbStore<Book[]>(shelfDb, 'shelf', 'readonly', (store) =>
          store.getAll(shelfRange(key)),
        ),
      )
      .then((items) => {
        if (version !== generation) return;
        rows.value = items.filter(validBook);
        if (rows.value.length !== items.length)
          showToast(defaultT('books.skipped'), { kind: 'warning' });
      })
      .catch(() => {
        if (version === generation) warn();
      });
  }
  function put(key: string | undefined, book: Book, remove = false) {
    // 每次写入有独立标识，两个标签从同一版本开始编辑也不会得到相同的下一版本。
    const expected = book.revision;
    book.revision = fileId();
    const snapshot = { ...book };
    const version = generation;
    function replace(next?: Book) {
      if (key === scope && version === generation)
        rows.value = [
          ...(next ? [{ ...next }] : []),
          ...rows.value.filter((item) => item.id !== book.id),
        ];
    }
    replace(remove ? undefined : book);
    if (!key) return;
    pending = pending
      .then(async () => {
        let conflict = false;
        let latest: Book | undefined;
        let droppedHandle = false;
        await withIndexedDbStore(shelfDb, 'shelf', 'readwrite', (store) => {
          const id = [key, book.id];
          const request = store.get(id);
          request.onsuccess = () => {
            latest = validBook(request.result) ? request.result : undefined;
            if ((latest?.revision ?? '') !== expected) {
              conflict = true;
              return;
            }
            try {
              if (remove) store.delete(id);
              else store.put(snapshot, id);
            } catch (error) {
              if (
                snapshot.handle &&
                error instanceof DOMException &&
                error.name === 'DataCloneError'
              ) {
                delete snapshot.handle;
                droppedHandle = true;
                try {
                  store.put(snapshot, id);
                  return;
                } catch {
                  /* 中止，避免误报已保存。 */
                }
              }
              store.transaction.abort();
            }
          };
          return request;
        });
        if (conflict) {
          replace(latest);
          if (version === generation && key === scope)
            showToast(defaultT('books.conflict'), {
              kind: 'warning',
              key: 'books-conflict',
            });
        } else if (droppedHandle) {
          delete book.handle;
          if (book.revision === snapshot.revision) replace(book);
        }
      })
      .catch(() => {
        if (version === generation && key === scope) warn();
      });
    return pending;
  }
  const recent = computed(() => [...rows.value].sort((a, b) => b.opened - a.opened));
  return { rows, recent, bind, put, attach, ready: () => ready };
});
export function useShelf() {
  const library = useLibrary();
  onScopeDispose(library.attach());
  const boot = inject(BOOT_RESULT_KEY, undefined);
  watch(
    () => boot?.scopeStorage.value,
    (key) => library.bind(key?.keyOf('books')),
    { immediate: true, flush: 'sync' },
  );
  const key = boot?.scopeStorage.value?.keyOf('books');
  return {
    get rows() {
      return library.rows;
    },
    get recent() {
      return library.recent;
    },
    ready: library.ready,
    put: (book: Book, remove = false) => library.put(key, book, remove),
  };
}
