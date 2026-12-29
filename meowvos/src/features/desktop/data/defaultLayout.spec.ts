import { APPS_APP_ID, SETTINGS_APP } from '@/domain/systemApps';
import { createPinia, setActivePinia } from 'pinia';
import { expect, it } from 'vitest';
import type { DesktopLayout } from '@/domain/desktop';
import { useDesktopStore } from '../stores/desktop';
import { createDefaultLayout } from './defaultLayout';

it('lays out the first page with large weather, calendar, large music, clock, links and the wooden fish', () => {
  const { pages } = createDefaultLayout();
  expect(pages).toHaveLength(2);
  const page = pages[0]!;
  expect(
    page
      .slice(0, 4)
      .map(({ widgetType, widgetSize, position }) => [
        widgetType,
        widgetSize,
        position?.col,
        position?.row,
      ]),
  ).toEqual([
    ['weather', 'large', 0, 0],
    ['calendar', 'medium', 4, 0],
    ['music', 'large', 6, 0],
    ['clock', 'small', 0, 2],
  ]);
  expect(page.find((item) => item.widgetType === 'calendar')?.widgetConfig).toEqual({
    widgetType: 'calendar',
    variant: 'date',
  });
  expect(
    page
      .filter((item) => item.type === 'link')
      .map(({ id, title, position }) => [id, title, position?.col, position?.row]),
  ).toEqual([
    ['default-blog', '阿星𝑷𝒍𝒖𝒔', 2, 2],
    ['default-zitie', '字帖生成', 3, 2],
    ['default-chatgpt', 'ChatGPT', 4, 2],
    ['default-gemini', 'Gemini', 5, 2],
    ['default-deepseek', 'DeepSeek', 6, 2],
    ['default-claude', 'Claude', 7, 2],
  ]);
  expect(page.find((item) => item.type === 'link' && item.id === 'default-blog')).toMatchObject({
    url: 'https://meowv.com/blog/',
    icon: 'https://meowv.com/favicon.png',
  });
  expect(page[5]).toMatchObject({
    url: 'https://meowv.com/zitie/',
    icon: 'https://meowv.com/zitie/icon.png',
  });
  expect(page[10]).toMatchObject({
    type: 'widget',
    widgetType: 'woodenFish',
    widgetSize: 'medium',
    position: { col: 8, row: 2 },
  });
  expect(page.some((item) => item.type === 'folder' || item.type === 'app')).toBe(false);
});

it('lays out the second page with hot topics and the poetry landscape', () => {
  const page = createDefaultLayout().pages[1]!;
  expect(
    page.map(({ widgetType, widgetSize, position }) => [
      widgetType,
      widgetSize,
      position?.col,
      position?.row,
    ]),
  ).toEqual([
    ['weiboHot', 'large', 0, 0],
    ['poetry', 'large', 6, 0],
  ]);
  expect(page[1]?.widgetConfig).toEqual({
    widgetType: 'poetry',
    variant: 'plain',
    refresh: 'period',
  });
});

it('pins the launcher, widgets, music, notes, wallpaper and settings in the dock', () => {
  setActivePinia(createPinia());
  const desktop = useDesktopStore();
  expect(desktop.dockPins).toEqual([
    APPS_APP_ID,
    'app-widgets',
    'app-music',
    'app-notes',
    'app-wallpaper',
    'app-settings',
  ]);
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
