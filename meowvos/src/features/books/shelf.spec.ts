import { it, vi, expect, afterEach } from 'vitest';
import { createPinia } from 'pinia';
import { defineComponent, h, shallowRef } from 'vue';
import { mount } from '@vue/test-utils';
import { BOOT_RESULT_KEY } from '@/contracts/boot';
import { useShelf, type Book } from './shelf';

const stored = vi.hoisted(() => new Map<string, Book>());
vi.mock('@/core/storage/indexedDbStore', () => ({
  withIndexedDbStore: async (
    _db: string,
    _store: string,
    mode: string,
    op: (s: unknown) => unknown,
  ) => {
    if (mode === 'readonly') return [...stored.values()].map((b) => ({ ...b }));
    const req = { onsuccess: () => {}, result: undefined as Book | undefined };
    op({
      get: ([, id]: string[]) => {
        req.result = stored.get(id);
        return req;
      },
      put: (book: Book) => stored.set(book.id, { ...book }),
      delete: ([, id]: string[]) => stored.delete(id),
    });
    req.onsuccess();
  },
}));
vi.mock('@/shared/composables/useToast', () => ({ showToast: vi.fn() }));
afterEach(() => stored.clear());

function open() {
  const scopeStorage = shallowRef<{ keyOf: () => string } | null>({ keyOf: () => 'a' });
  let shelf!: ReturnType<typeof useShelf>;
  const wrapper = mount(
    defineComponent({
      setup() {
        shelf = useShelf();
        return () => h('div');
      },
    }),
    {
      global: {
        plugins: [createPinia()],
        provide: { [BOOT_RESULT_KEY as symbol]: { scopeStorage } },
      },
    },
  );
  return { shelf, wrapper, scopeStorage };
}
it('rejects all queued stale revisions, including remove, and restores the other tab’s checkpoint', async () => {
  const { shelf, wrapper, scopeStorage } = open();
  await shelf.ready();
  const book: Book = {
    id: 'id',
    title: 'A',
    format: 'txt',
    author: '',
    added: 1,
    opened: 2,
    progress: 0,
    revision: '',
  };
  await shelf.put(book);
  stored.set(book.id, { ...book, revision: 'other-tab', progress: 0.8 });
  book.progress = 0.2;
  await Promise.all([shelf.put(book), shelf.put(book), shelf.put(book, true)]);
  expect(stored.get(book.id)).toMatchObject({ progress: 0.8, revision: 'other-tab' });
  expect(shelf.recent[0].progress).toBe(0.8);
  scopeStorage.value = null;
  expect(shelf.rows).toEqual([]);
  wrapper.unmount();
});
it('releases the last consumer and its in-memory records', async () => {
  const { shelf, wrapper } = open();
  await shelf.ready();
  await shelf.put({
    id: 'b',
    title: 'B',
    format: 'txt',
    author: '',
    added: 1,
    opened: 2,
    progress: 0,
    revision: '',
  });
  expect(shelf.rows.length).toBe(1);
  wrapper.unmount();
  expect(shelf.rows.length).toBe(0);
  expect(stored.has('b')).toBe(true);
});

it('skips corrupt records without hiding other books or deleting local files', async () => {
  stored.set('invalid', { title: 'invalid' } as Book);
  stored.set('ok', {
    id: 'ok',
    title: 'Readable',
    author: '',
    format: 'epub',
    added: 0,
    opened: 0,
    progress: 0,
    revision: 'saved',
  });
  const { shelf, wrapper } = open();
  await shelf.ready();
  expect(shelf.rows.map((book) => book.id)).toEqual(['ok']);
  expect(stored.size).toBe(2);
  wrapper.unmount();
});
