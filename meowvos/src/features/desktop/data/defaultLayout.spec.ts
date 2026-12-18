import { APPS_APP_ID, SETTINGS_APP } from '@/domain/systemApps';
import { createPinia, setActivePinia } from 'pinia';
import { expect, it } from 'vitest';
import type { DesktopLayout } from '@/domain/desktop';
import { useDesktopStore } from '../stores/desktop';
import { createDefaultLayout } from './defaultLayout';

it('lays out four widgets above a mini clock, blog and GitHub links and the AI tools folder on one page', () => {
  const { pages } = createDefaultLayout();
  expect(pages).toHaveLength(1);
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
    ['weiboHot', 'large', 0, 0],
    ['music', 'medium', 4, 0],
    ['weather', 'medium', 6, 0],
    ['calendar', 'medium', 8, 0],
  ]);
  expect(page.find((item) => item.widgetType === 'calendar')?.widgetConfig).toEqual({
    widgetType: 'calendar',
    variant: 'date',
  });
  expect(page[4]).toMatchObject({
    widgetType: 'clock',
    widgetSize: 'mini',
    position: { col: 0, row: 2 },
  });
  expect(page[5]).toMatchObject({
    type: 'link',
    title: '阿星𝑷𝒍𝒖𝒔',
    url: 'https://meowv.com/blog/',
    icon: 'https://meowv.com/favicon.png',
    position: { col: 1, row: 2 },
  });
  expect(page[6]).toMatchObject({
    type: 'link',
    title: 'GitHub',
    url: 'https://github.com',
    position: { col: 2, row: 2 },
  });
  const folders = page.filter((item) => item.type === 'folder');
  expect(folders.map((item) => item.title)).toEqual(['AI 工具']);
  expect(folders[0]?.children?.length).toBe(4);
  expect(folders.map((item) => item.position)).toEqual([{ col: 3, row: 2 }]);
  expect(page.filter((item) => item.type === 'link')).toHaveLength(2);
  expect(page.some((item) => item.type === 'app')).toBe(false);
});

it('pins the system apps in the dock without repeating desktop widgets', () => {
  setActivePinia(createPinia());
  const desktop = useDesktopStore();
  expect(desktop.dockPins).toEqual([
    APPS_APP_ID,
    'app-settings',
    'app-explore',
    'app-wallpaper',
    'app-widgets',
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
