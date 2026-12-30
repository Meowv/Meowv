import { expect, it } from 'vitest';
import type { GridSlot } from './gridMetrics';
import { resolveReflow, validatePageSlots } from './reflowEngine';

const slot = (col: number, row: number, cols = 1, rows = 1): GridSlot => ({ col, row, cols, rows });

it('moves a multi-cell tile into a partly empty rectangle and fits all covered icons into its source', () => {
  const slots = new Map([
    ['widget', slot(0, 0, 4, 2)],
    ['a', slot(5, 0)],
    ['b', slot(6, 0)],
    ['c', slot(5, 1)],
    ['d', slot(7, 1)],
    ['unrelated', slot(9, 0, 2, 2)],
  ]);
  const request = { slots, sourceId: 'widget', position: { col: 4, row: 0 }, columns: 12 };
  const result = resolveReflow(request);
  expect(result.valid).toBe(true);
  if (!result.valid) return;
  expect(result.movedIds).toEqual(['widget', 'a', 'b', 'c', 'd']);
  expect(result.slots.get('widget')).toEqual(slot(4, 0, 4, 2));
  expect(result.slots.get('unrelated')).toBe(slots.get('unrelated'));
  expect(
    [...result.slots].filter(([id]) => 'abcd'.includes(id)).every(([, value]) => value.col < 4),
  ).toBe(true);
  expect(validatePageSlots(result.slots, 12)).toBe(true);
  expect(resolveReflow({ ...request, slots: new Map([...slots].reverse()) })).toEqual(result);
  expect(slots.get('widget')).toEqual(slot(0, 0, 4, 2));
});

it('allows the new rectangle to overlap its own source and swaps a covered tile into the source', () => {
  const slots = new Map([
    ['tall', slot(0, 0, 2, 4)],
    ['icon', slot(2, 2)],
  ]);
  const result = resolveReflow({
    slots,
    sourceId: 'tall',
    position: { col: 1, row: 0 },
    columns: 4,
  });
  expect(result).toMatchObject({
    valid: true,
    movedIds: ['tall', 'icon'],
    target: slot(1, 0, 2, 4),
    slots: new Map([
      ['tall', slot(1, 0, 2, 4)],
      ['icon', slot(0, 0)],
    ]),
  });
});

it('moves a covered widget to the nearby rectangle when the source is too small', () => {
  const slots = new Map([
    ['icon', slot(0, 0)],
    ['widget', slot(2, 0, 2, 2)],
    ['other', slot(0, 1)],
  ]);
  const result = resolveReflow({
    slots,
    sourceId: 'icon',
    position: { col: 2, row: 0 },
    columns: 6,
  });
  expect(result).toMatchObject({
    valid: true,
    movedIds: ['icon', 'widget'],
    slots: new Map([
      ['icon', slot(2, 0)],
      ['widget', slot(3, 0, 2, 2)],
      ['other', slot(0, 1)],
    ]),
  });
});

it('pushes an adjacent tile out of the way when the large tile has no free rectangle', () => {
  const slots = new Map([
    ['icon', slot(0, 0)],
    ['widget', slot(1, 0, 3, 2)],
    ['blocker', slot(0, 1)],
  ]);
  const result = resolveReflow({
    slots,
    sourceId: 'icon',
    position: { col: 3, row: 0 },
    columns: 4,
  });
  expect(result).toMatchObject({
    valid: true,
    movedIds: ['icon', 'widget', 'blocker'],
    slots: new Map([
      ['icon', slot(3, 0)],
      ['widget', slot(0, 0, 3, 2)],
      ['blocker', slot(3, 1)],
    ]),
  });
});

it('can add a bounded number of rows for large rectangles and rejects out-of-bounds targets', () => {
  const slots = new Map([
    ['icon', slot(0, 0)],
    ['widget', slot(0, 1, 4, 4)],
  ]);
  expect(
    resolveReflow({ slots, sourceId: 'icon', position: { col: 3, row: 1 }, columns: 4 }),
  ).toMatchObject({
    valid: true,
    slots: new Map([
      ['icon', slot(3, 1)],
      ['widget', slot(0, 2, 4, 4)],
    ]),
  });
  for (const position of [
    { col: 1, row: 0 },
    { col: -1, row: 0 },
    { col: 0, row: 1000 },
  ]) {
    expect(resolveReflow({ slots, sourceId: 'widget', position, columns: 4 })).toEqual({
      valid: false,
      reason: 'out-of-bounds',
    });
  }
});

it('keeps every original size and ID across reproducible mixed and crowded layouts', () => {
  let seed = 23;
  const pick = (limit: number) => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return Math.floor((seed / 2 ** 32) * limit);
  };
  const columns = 8;
  let valid = 0;
  for (let sample = 0; sample < 80; sample++) {
    const slots = new Map<string, GridSlot>();
    for (let index = 0; index < 85; index++) {
      const next = new Map(slots).set(
        String(index),
        slot(pick(columns), pick(9), 1 + pick(4), 1 + pick(4)),
      );
      if (validatePageSlots(next, columns)) slots.set(String(index), next.get(String(index))!);
    }
    const sourceId = [...slots.keys()][pick(slots.size)]!;
    const source = slots.get(sourceId)!;
    const before = structuredClone(slots);
    const result = resolveReflow({
      slots,
      sourceId,
      columns,
      position: { col: pick(columns - source.cols + 1), row: pick(10) },
    });
    expect(slots).toEqual(before);
    if (!result.valid) continue;
    valid++;
    expect(validatePageSlots(result.slots, columns)).toBe(true);
    expect(result.slots.size).toBe(slots.size);
    for (const [id, start] of slots) {
      const end = result.slots.get(id)!;
      expect(end).toMatchObject({ cols: start.cols, rows: start.rows });
      expect(result.movedIds.includes(id)).toBe(start.col !== end.col || start.row !== end.row);
    }
  }
  expect(valid).toBeGreaterThan(50);
});
