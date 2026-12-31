import { describe, expect, it } from 'vitest';
import {
  dedupeRecent,
  mergeRecent,
  RECENT_LIMIT,
  recentRecord,
  recentResourceMatcher,
  sameRecentEntry,
  sameRecentResource,
  updateRecent,
} from './recent';

const file = new File(['record'], 'test.txt', { lastModified: 20 });
const row = (id: string, lastOpenedAt: number, name = `${id}.txt`) => ({
  ...recentRecord(
    { file: new File(['record'], name, { lastModified: 20 }), source: 'app' },
    'reader',
    id,
  ),
  lastOpenedAt,
});
const handle = (key: string) =>
  ({
    key,
    isSameEntry: async (other: { key?: string }) => other.key === key,
  }) as unknown as FileSystemFileHandle;

describe('recent-file merge', () => {
  it('keeps time order even when an older open commits after a newer one', () => {
    const a = row('a', 10);
    const b = row('b', 20);
    expect(updateRecent([b], a)).toEqual([b, a]);
    const newest = row('a', 30);
    expect(updateRecent([newest, b], a)).toEqual([newest, b]);
    expect(sameRecentEntry(a, newest)).toBe(false);
  });

  it('replaces an existing entry when the same file is opened again', () => {
    const first = row('first', 10, 'same.txt');
    const again = row('second', 20, 'same.txt');
    const rows = updateRecent([first], again);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ id: 'first', name: 'same.txt', lastOpenedAt: 20 });
  });

  it('prefers handle identity over metadata and falls back to metadata without handles', async () => {
    const left = { ...row('a', 10, 'same.txt'), handle: handle('left') };
    const right = { ...row('b', 20, 'same.txt'), handle: handle('right') };
    expect(await sameRecentResource(left, right)).toBe(false);
    expect(
      await sameRecentResource(left, { ...row('c', 30, 'same.txt'), handle: handle('left') }),
    ).toBe(true);
    expect(await sameRecentResource({ ...left, handle: undefined }, right)).toBe(true);
    const matcher = await recentResourceMatcher(
      { file: new File(['record'], 'same.txt', { lastModified: 20 }), handle: handle('left') },
      [left, right],
    );
    expect(matcher(left)).toBe(true);
    expect(matcher(right)).toBe(false);
  });

  it('deduplicates stored rows by resource while preserving distinct files with equal metadata', async () => {
    const rows = [
      { ...row('old', 10, 'same.txt'), handle: handle('a') },
      { ...row('new', 20, 'same.txt'), handle: handle('a') },
      { ...row('other', 30, 'same.txt'), handle: handle('b') },
      row('legacy-old', 40, 'legacy.txt'),
      row('legacy-new', 50, 'legacy.txt'),
    ];
    expect((await dedupeRecent(rows)).map(({ id }) => id)).toEqual(['legacy-new', 'other', 'new']);
  });

  it('restores at original times, keeps concurrently reopened entries, and never evicts live rows', () => {
    const a = row('a', 10);
    const b = row('b', 20);
    const aNew = row('a', 30);
    const cNew = row('c', 40);
    expect(mergeRecent([cNew, aNew], [a, b])).toEqual({ rows: [cNew, aNew, b], result: 1 });
    expect(mergeRecent([b], [row('old', 5, 'b.txt')])).toEqual({ rows: [b], result: 0 });
    const live = Array.from({ length: RECENT_LIMIT - 1 }, (_, n) => row('live-' + n, n));
    const result = mergeRecent(live, [a, b]);
    expect(result.result).toBe(1);
    expect(result.rows).toContain(b);
    expect(result.rows).not.toContain(a);
    expect(result.rows).toEqual(expect.arrayContaining(live));
  });
});
