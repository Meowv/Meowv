import { describe, expect, it } from 'vitest';
import { mergeWoodenFish, normalizeWoodenFish } from './woodenFish';

describe('normalizeWoodenFish', () => {
  it('accepts valid synced payloads and rejects malformed ones', () => {
    expect(
      normalizeWoodenFish({
        version: 1,
        total: 12,
        days: { '2026-12-21': 4 },
        muted: ['desktop:fish'],
      }),
    ).toEqual({
      version: 1,
      total: 12,
      days: { '2026-12-21': 4 },
      muted: ['desktop:fish'],
    });
    expect(normalizeWoodenFish({ version: 2, total: 1, days: {}, muted: [] })).toBeUndefined();
    expect(normalizeWoodenFish({ version: 1, total: -1, days: {}, muted: [] })).toBeUndefined();
    expect(
      normalizeWoodenFish({ version: 1, total: 1, days: { bad: 1 }, muted: [] }),
    ).toBeUndefined();
    expect(normalizeWoodenFish({ version: 1, total: 1, days: {}, muted: [''] })).toBeUndefined();
  });
});

describe('mergeWoodenFish', () => {
  it('is idempotent and keeps the larger count per day', () => {
    const left = { version: 1, total: 10, days: { '2026-12-21': 4 }, muted: ['a'] };
    const right = {
      version: 1,
      total: 15,
      days: { '2026-12-21': 6, '2026-12-22': 2 },
      muted: ['b'],
    };
    const merged = mergeWoodenFish(left, right);
    expect(merged).toEqual({
      version: 1,
      total: 15,
      days: { '2026-12-21': 6, '2026-12-22': 2 },
      muted: ['a', 'b'],
    });
    expect(mergeWoodenFish(merged, merged)).toEqual(merged);
    expect(mergeWoodenFish(left, undefined)).toEqual({
      version: 1,
      total: 10,
      days: { '2026-12-21': 4 },
      muted: ['a'],
    });
  });
});
