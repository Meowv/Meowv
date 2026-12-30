import { describe, expect, it } from 'vitest';
import {
  getDesktopGridMetrics,
  getGridColumns,
  getWidgetPixelSize,
  nearestFolderInsertion,
  withVirtualTrailingPage,
} from '../engine/gridMetrics';
import type { DesktopItem } from '@/domain/desktop';

describe('getDesktopGridMetrics', () => {
  it.each([
    [300, 58, 12],
    [400, 83, 12],
    [520, 113, 12],
    [600, 64, 28],
    [767, 64, 28],
  ])('keeps square cells at %ipx', (width, cell, gap) => {
    expect(getDesktopGridMetrics(width, 800)).toEqual({
      columnWidth: cell,
      rowHeight: cell,
      gap,
      sideInset: 16,
    });
  });

  it.each([
    [768, 700, 72, 28],
    [1024, 800, 76, 32],
    [1200, 700, 76, 32],
    [1300, 1000, 80, 44],
    [1920, 1080, 80, 44],
  ])(
    'uses the desktop width at %i×%i while preserving the row cadence',
    (width, height, rowHeight, gap) => {
      const metrics = getDesktopGridMetrics(width, height);
      const columns = getGridColumns(width);
      expect(metrics).toMatchObject({ rowHeight, gap, sideInset: 48 });
      expect(
        metrics.columnWidth * columns + gap * (columns - 1) + metrics.sideInset * 2,
      ).toBeCloseTo(width);
    },
  );

  it('uses the same rectangular tracks for widget previews and drag sizes', () => {
    expect(getWidgetPixelSize('large', getDesktopGridMetrics(1280, 800))).toEqual({
      width: 454.4,
      height: 184,
    });
  });
});

describe('getGridColumns', () => {
  it('matches the CSS breakpoints', () => {
    expect(getGridColumns(390)).toBe(4);
    expect(getGridColumns(640)).toBe(6);
    expect(getGridColumns(1023)).toBe(6);
    expect(getGridColumns(1024)).toBe(8);
    expect(getGridColumns(1280)).toBe(10);
    expect(getGridColumns(1920)).toBe(12);
  });
});

describe('withVirtualTrailingPage', () => {
  it('appends an empty page when the last page has content', () => {
    const pages = [[{ id: 'a' } as DesktopItem]];
    expect(withVirtualTrailingPage(pages)).toHaveLength(2);
  });

  it('does not append when the last page is already empty', () => {
    const pages = [[{ id: 'a' } as DesktopItem], []];
    expect(withVirtualTrailingPage(pages)).toHaveLength(2);
  });

  it('never mutates the input', () => {
    const pages = [[{ id: 'a' } as DesktopItem]];
    withVirtualTrailingPage(pages);
    expect(pages).toHaveLength(1);
  });
});

describe('nearestFolderInsertion', () => {
  const links: DesktopItem[] = Array.from({ length: 6 }, (_, index) => ({
    id: `link-${index}`,
    type: 'link',
    title: `Link ${index}`,
  }));
  const widget: DesktopItem = { id: 'wide', type: 'widget', title: 'Wide', widgetSize: 'large' };

  it('fills the gap skipped by a wide widget without moving its slot', () => {
    expect(nearestFolderInsertion([...links, widget], 8, { col: 6, row: 0 })).toBe(6);
  });

  it('appends for the available slot after the widget or on an empty page', () => {
    expect(nearestFolderInsertion([...links, widget], 8, { col: 4, row: 1 })).toBe(7);
    expect(nearestFolderInsertion([], 8, { col: 7, row: 4 })).toBe(0);
  });

  it('inserts after a sized folder instead of onto its reserved cells', () => {
    const tall: DesktopItem = {
      id: 'folder-tall',
      type: 'folder',
      title: 'Games',
      widgetSize: 'tall',
    };
    // 2×4 文件夹占据行首，新项只能插到它之后。
    expect(nearestFolderInsertion([tall], 8, { col: 0, row: 0 })).toBe(1);
  });
});
