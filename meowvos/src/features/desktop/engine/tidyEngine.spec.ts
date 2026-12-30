import { describe, expect, it } from 'vitest';
import type { DesktopItem, WidgetSize } from '@/domain/desktop';
import { resolvePageSlots } from './gridMetrics';
import { tidyPage } from './tidyEngine';

function tile(id: string, col: number, row: number, size?: WidgetSize): DesktopItem {
  return {
    id,
    title: id,
    type: size ? 'widget' : 'link',
    position: { col, row },
    ...(size ? { widgetType: 'clock' as const, widgetSize: size } : { url: `https://${id}.test` }),
  };
}

function places(items: readonly DesktopItem[]) {
  return Object.fromEntries(
    [...resolvePageSlots(items, 10)].map(([id, { col, row }]) => [id, [col, row]]),
  );
}

describe('tidyPage', () => {
  it('closes local gaps around an anchor in both rows without changing order or size', () => {
    const items = [
      tile('a', 0, 0, 'medium'),
      tile('b', 3, 0),
      tile('c', 5, 0),
      tile('d', 3, 1),
      tile('e', 5, 1),
    ];
    const tidy = tidyPage(items, 10);
    expect(places(tidy)).toEqual({ a: [0, 0], b: [2, 0], c: [3, 0], d: [2, 1], e: [3, 1] });
    expect(tidy.map(({ id, widgetSize }) => [id, widgetSize])).toEqual(
      items.map(({ id, widgetSize }) => [id, widgetSize]),
    );
    expect(places(items)).toMatchObject({ b: [3, 0], c: [5, 0] });
    expect(tidyPage(tidy, 10)).toEqual(tidy);
  });

  it('preserves blank bands between regions and compacts toward anchors in either direction', () => {
    const items = [
      tile('left', 0, 0, 'medium'),
      tile('near-left', 3, 0),
      tile('near-left-below', 3, 1),
      tile('right', 8, 0, 'medium'),
      tile('near-right', 6, 0),
      tile('bottom', 4, 5),
      tile('near-bottom', 4, 3),
      tile('alone', 9, 7),
    ];
    const tidy = tidyPage(items, 10);
    expect(places(tidy)).toEqual({
      left: [0, 0],
      'near-left': [2, 0],
      'near-left-below': [2, 1],
      right: [8, 0],
      'near-right': [7, 0],
      bottom: [4, 5],
      'near-bottom': [4, 4],
      alone: [9, 7],
    });
    expect(tidyPage(tidy, 10)).toEqual(tidy);
  });

  it('moves a touching group together when moving one item would break its alignment', () => {
    const items = [
      tile('anchor', 0, 4, 'portrait'),
      tile('widget', 3, 4, 'medium'),
      tile('icon', 5, 4),
    ];
    const tidy = tidyPage(items, 10);
    expect(places(tidy)).toEqual({ anchor: [0, 4], widget: [2, 4], icon: [4, 4] });
    expect(tidyPage(tidy, 10)).toEqual(tidy);
  });

  it('retains isolated tiles, intentional wide gaps and already aligned layouts', () => {
    const items = [tile('a', 0, 1, 'medium'), tile('b', 6, 1, 'medium'), tile('c', 8, 2)];
    expect(tidyPage(items, 10).every((item, index) => item === items[index])).toBe(true);
    const single = [tile('only', 7, 8)];
    expect(tidyPage(single, 10)[0]).toBe(single[0]);
  });
});
