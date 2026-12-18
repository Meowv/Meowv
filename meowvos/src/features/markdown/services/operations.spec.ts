import { expect, it, vi } from 'vitest';
import { createFile } from './file-system';
const permissions = { queryPermission: async () => 'granted', requestPermission: vi.fn() };
const missing = () => new DOMException('missing', 'NotFoundError');
it('does not truncate or remove a competing file', async () => {
  const dir = {
    ...permissions,
    removeEntry: vi.fn(),
    getFileHandle: vi
      .fn()
      .mockRejectedValueOnce(missing())
      .mockResolvedValue({ getFile: async () => new File(['existing'], 'a.md') }),
  };
  await expect(createFile(dir as never, 'a.md')).rejects.toMatchObject({ code: 'ALREADY_EXISTS' });
  expect(dir.removeEntry).not.toHaveBeenCalled();
});
it('serializes simultaneous creates', async () => {
  let exists = false;
  const dir = {
    ...permissions,
    getFileHandle: async (_: string, opts?: { create: boolean }) => {
      if (!exists && !opts?.create) throw missing();
      exists = true;
      return { getFile: async () => new File([], 'a.md') };
    },
  };
  const results = await Promise.allSettled([1, 2].map(() => createFile(dir as never, 'a.md')));
  expect(results.map((r) => r.status)).toEqual(['fulfilled', 'rejected']);
});
it.each(['missing', 'changed', 'ok'])(
  'verifies the copy before deleting a moved file (%s)',
  async (scenario) => {
    const { moveEntry } = await import('./file-system');
    const original = new File(['abc'], 'a.md');
    const source = { kind: 'file', getFile: async () => original, isSameEntry: async () => true };
    const parent = {
      ...permissions,
      async *entries() {
        yield ['a.md', source];
      },
      removeEntry: vi.fn(),
    };
    let written = false;
    const dest = {
      kind: 'file',
      getFile: async () =>
        written
          ? scenario === 'changed'
            ? new File(['xyz'], 'a.md')
            : original
          : new File([], 'a.md'),
      isSameEntry: async () => true,
      createWritable: async () => ({
        write: vi.fn(),
        close: () => {
          written = true;
        },
      }),
    };
    const target = {
      ...permissions,
      async *entries() {
        if (scenario !== 'missing') yield ['a.md', dest];
      },
      getFileHandle: async (_: string, opts?: { create: boolean }) => {
        if (!opts?.create) throw missing();
        return dest;
      },
    };
    const result = moveEntry(parent as never, 'a.md', target as never);
    if (scenario === 'ok') await expect(result).resolves.toBe(dest);
    else await expect(result).rejects.toMatchObject({ code: 'OPERATION_FAILED' });
    expect(parent.removeEntry).toHaveBeenCalledTimes(scenario === 'ok' ? 1 : 0);
  },
);
