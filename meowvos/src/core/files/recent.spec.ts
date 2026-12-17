import { describe, expect, it } from 'vitest';
import { mergeRecent, RECENT_LIMIT, recentRecord, sameRecentEntry, updateRecent } from './recent';

const file = new File(['record'], 'test.txt', { lastModified: 20 });
const row = (id: string, lastOpenedAt: number) => ({
  ...recentRecord({ file, source: 'app' }, 'reader', id),
  lastOpenedAt,
});

describe('recent-file merge', () => {
  it('keeps time order even when an older open commits after a newer one', () => {
    const a = row('a', 10);
    const b = row('b', 20);
    expect(updateRecent([b], a)).toEqual([b, a]);
    const newest = row('a', 30);
    expect(updateRecent([newest, b], a)).toEqual([newest, b]);
    expect(sameRecentEntry(a, newest)).toBe(false);
  });

  it('restores at original times, keeps concurrently reopened entries, and never evicts live rows', () => {
    const a = row('a', 10);
    const b = row('b', 20);
    const aNew = row('a', 30);
    const cNew = row('c', 40);
    expect(mergeRecent([cNew, aNew], [a, b])).toEqual({ rows: [cNew, aNew, b], result: 1 });
    const live = Array.from({ length: RECENT_LIMIT - 1 }, (_, n) => row('live-' + n, n));
    const result = mergeRecent(live, [a, b]);
    expect(result.result).toBe(1);
    expect(result.rows).toContain(b);
    expect(result.rows).not.toContain(a);
    expect(result.rows).toEqual(expect.arrayContaining(live));
  });
});
