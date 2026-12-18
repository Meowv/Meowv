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
