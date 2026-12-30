import { expect, it } from 'vitest';
import type { DesktopItem, DesktopLayout } from '@/domain/desktop';
import { applyPageSlots, planCrossPagePlacement } from './freePlacement';
import { locateItem } from './layoutEngine';

function item(id: string, col?: number, row?: number): DesktopItem {
  const base: DesktopItem = { id, type: 'link', title: id, url: `https://example.test/${id}` };
  return col === undefined || row === undefined ? base : { ...base, position: { col, row } };
}

const columns = 6;

function layout(): DesktopLayout {
  return {
    pages: [[item('a', 0, 0), item('b', 1, 0)], [item('c', 0, 0)]],
  };
}

it('moves an item to a precise slot on another page and makes room there', () => {
  const plan = planCrossPagePlacement(layout(), item('a', 0, 0), 0, 1, { col: 0, row: 0 }, columns);
  expect(plan).toBeDefined();
  expect(plan!.pageIndex).toBe(1);
  expect(plan!.position).toEqual({ col: 0, row: 0 });

  // 临时布局：源页已移除，目标页包含源项与让位后的原项。
  expect(plan!.layout.pages[0]!.map((entry) => entry.id)).toEqual(['b']);
  const target = plan!.layout.pages[1]!;
  expect(target.map((entry) => entry.id).sort()).toEqual(['a', 'c']);
  const placed = target.find((entry) => entry.id === 'a')!;
  expect(placed.position).toEqual({ col: 0, row: 0 });
  const shifted = target.find((entry) => entry.id === 'c')!;
  expect(shifted.position).not.toEqual({ col: 0, row: 0 });

  // 落位后的布局可以继续用于预览；源项在目标页只有一份。
  const preview = applyPageSlots(plan!);
  expect(preview.pages[1]!.filter((entry) => entry.id === 'a')).toHaveLength(1);
});

it('rejects same-page and missing-source requests', () => {
  expect(
    planCrossPagePlacement(layout(), item('a', 0, 0), 0, 0, { col: 0, row: 0 }, columns),
  ).toBeUndefined();
  expect(
    planCrossPagePlacement(layout(), item('missing'), 0, 1, { col: 0, row: 0 }, columns),
  ).toBeUndefined();
});

it('keeps the source page untouched when the target slot is out of bounds', () => {
  const plan = planCrossPagePlacement(
    layout(),
    item('a', 0, 0),
    0,
    1,
    { col: 99, row: 0 },
    columns,
  );
  expect(plan).toBeUndefined();
});

it('locates the moved item on the destination page of the plan', () => {
  const plan = planCrossPagePlacement(
    layout(),
    item('a', 0, 0),
    0,
    1,
    { col: 2, row: 1 },
    columns,
  )!;
  const location = locateItem(plan.layout, 'a');
  expect(location?.pageIndex).toBe(1);
  expect(location?.parentFolderId).toBeUndefined();
});
