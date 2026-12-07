import { SETTINGS_APP } from '@/domain/systemApps';
import { createPinia, setActivePinia } from 'pinia';
import { expect, it } from 'vitest';
import type { DesktopLayout } from '@/domain/desktop';
import { useDesktopStore } from '../stores/desktop';
import { createDefaultLayout } from './defaultLayout';

it('uses a wide weather card, two squares, and stocked folders on a new desktop', () => {
  const { pages } = createDefaultLayout();
  expect(
    pages[0]?.slice(0, 3).map(({ widgetType, widgetSize }) => [widgetType, widgetSize]),
  ).toEqual([
    ['weather', 'large'],
    ['calendar', 'medium'],
    ['clock', 'medium'],
  ]);
  expect(
    pages[0]?.filter((item) => item.type === 'folder').every((item) => !!item.children?.length),
  ).toBe(true);
  expect(pages[1]?.filter((item) => item.type === 'widget').map((item) => item.widgetType)).toEqual(
    ['weiboHot'],
  );
  expect(pages[1]?.find((item) => item.widgetType === 'weiboHot')?.title).toBe('微博热搜');
  expect(pages.flat().some((item) => item.widgetType === 'stickyNote')).toBe(false);
});

it('restores saved positions and dimensions with the new default available', () => {
  setActivePinia(createPinia());
  const desktop = useDesktopStore();
  const saved: DesktopLayout = {
    pages: [
      [
        {
          type: 'widget',
          id: 'weather',
          title: 'Weather',
          widgetType: 'weather',
          widgetSize: 'small',
        },
        { type: 'link', id: 'mine', title: 'Mine', url: 'https://example.com' },
      ],
    ],
  };
  desktop.restoreStorage(null, { layout: structuredClone(saved) });
  expect(desktop.layout.pages[0]).toEqual(saved.pages[0]);
  expect(desktop.addAppShortcut(SETTINGS_APP.id)).toBe(true);
  expect(desktop.addAppShortcut(SETTINGS_APP.id)).toBe(false);
  expect(desktop.layout.pages[0]).toEqual([...saved.pages[0]!, SETTINGS_APP]);
  desktop.removeItem(SETTINGS_APP.id);
  expect(desktop.layout.pages[0]).toEqual(saved.pages[0]);
});
