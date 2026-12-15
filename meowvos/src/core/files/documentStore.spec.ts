import { it, expect, vi } from 'vitest';
import { documentStore, DocumentConflict } from './documentStore';
const db = vi.hoisted(() => new Map<string, unknown>());
vi.mock('@/core/storage/indexedDbStore', () => ({
  withIndexedDbStore: async (
    _: string,
    __: string,
    ___: string,
    fn: (s: unknown) => IDBRequest,
  ) => {
    const request = fn({
      get: (key: string[]) => ({ result: db.get(JSON.stringify(key)) }),
      put: (v: unknown, key: string[]) => db.set(JSON.stringify(key), structuredClone(v)),
      delete: (key: string[]) => db.delete(JSON.stringify(key)),
    });
    request.onsuccess?.call(request, new Event('success'));
    return request.result;
  },
}));
it('keeps application and account namespaces independent and rejects stale updates and deletes', async () => {
  const a = documentStore<string>('A', 'mind'),
    b = documentStore<string>('B', 'mind'),
    c = documentStore<string>('A', 'mermaid');
  const doc = {
    id: 'shared',
    title: '标题',
    revision: '',
    createdAt: 1,
    updatedAt: 2,
    content: 'first',
  };
  const first = await a.write(doc);
  expect(await b.read('shared')).toBeUndefined();
  expect(await c.read('shared')).toBeUndefined();
  await b.write(doc);
  await a.write({ ...first, content: 'second' });
  await expect(a.write({ ...first, content: 'stale' })).rejects.toBeInstanceOf(DocumentConflict);
  await expect(a.write(first, true)).rejects.toBeInstanceOf(DocumentConflict);
  expect((await a.read('shared'))?.content).toBe('second');
  expect((await b.read('shared'))?.content).toBe('first');
});
