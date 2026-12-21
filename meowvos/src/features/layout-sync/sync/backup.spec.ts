import { expect, it } from 'vitest';
import type { DesktopLayout } from '@/domain/desktop';
import { createDefaultLayout } from '@/features/desktop';
import { readLayoutBackup, stripLegacyWidgetConfigs } from './backup';

it('rejects unsupported calculator sizes and accepts supported ones', () => {
  const tiles = ['mini', 'small'].map((widgetSize) => ({
    id: widgetSize,
    type: 'widget',
    title: 'Calculator',
    widgetType: 'calculator',
    widgetSize,
  }));
  expect(readLayoutBackup({ layout: { pages: [[tiles[0]]] } })).toMatchObject({
    errorPath: 'layout.pages[0][0].widgetSize',
  });
  expect(readLayoutBackup({ layout: { pages: [[tiles[1]]] } })).toMatchObject({
    layout: { pages: [[tiles[1]]] },
  });
});

it('round-trips all countdown sizes, calendar dates and configurations with no target yet', () => {
  const widget = {
    id: 'countdown',
    type: 'widget',
    title: '倒计时',
    widgetType: 'countdown',
    widgetOpacity: 45,
  };
  const config = {
    widgetType: 'countdown',
    targetDate: '2026-12-26T16:00:00.000Z',
    eventName: '😀'.repeat(40),
  };
  const layout = {
    pages: [
      [
        { ...widget, widgetSize: 'mini', widgetConfig: config },
        {
          ...widget,
          id: 'other',
          widgetSize: 'small',
          widgetConfig: { ...config, targetDate: '2026-12-27T00:00:00.000Z' },
        },
        { ...widget, id: 'unset', widgetSize: 'medium' },
      ],
    ],
  };
  expect(readLayoutBackup(JSON.parse(JSON.stringify({ layout })))).toMatchObject({ layout });
  for (const [field, value] of [
    ['targetDate', '2026-02-29'],
    ['eventName', '😀'.repeat(41)],
  ]) {
    expect(
      readLayoutBackup({
        layout: { pages: [[{ ...widget, widgetConfig: { ...config, [field!]: value } }]] },
      }),
    ).toEqual({ errorPath: `layout.pages[0][0].widgetConfig.${field}` });
  }
});

it('round-trips a mini clock with its independent time zone', () => {
  const layout = {
    pages: [
      [
        {
          id: 'clock',
          type: 'widget',
          title: '时钟',
          widgetType: 'clock',
          widgetSize: 'mini',
          widgetConfig: { widgetType: 'clock', timezone: 'Asia/Tokyo' },
        },
      ],
    ],
  };
  expect(readLayoutBackup(JSON.parse(JSON.stringify({ layout })))).toMatchObject({ layout });
});

it('round-trips a current desktop backup with widget configuration', () => {
  const layout = createDefaultLayout();
  const payload = JSON.parse(JSON.stringify({ layout, exported_at: new Date().toISOString() }));
  const restored = readLayoutBackup(payload);
  expect(restored).toMatchObject({ layout });
  expect('itemCount' in restored && restored.itemCount).toBeGreaterThan(0);
});

it('rejects malformed containers, unsafe URLs and widget configs before applying a backup', () => {
  expect(readLayoutBackup({ items: [] })).toHaveProperty('errorPath');
  expect(readLayoutBackup({ layout: { dock: [] } })).toHaveProperty('errorPath');
  const item = { id: 'a', type: 'link', title: 'A', url: 'javascript:alert(1)' };
  expect(readLayoutBackup({ layout: { pages: [[item]] } })).toHaveProperty(
    'errorPath',
    'layout.pages[0][0].url',
  );
  const widget = {
    id: 'a',
    type: 'widget',
    title: 'Note',
    widgetType: 'stickyNote',
    widgetConfig: { widgetType: 'stickyNote', content: { bad: true } },
  };
  expect(readLayoutBackup({ layout: { pages: [[widget]] } })).toHaveProperty(
    'errorPath',
    'layout.pages[0][0].widgetConfig',
  );
});

it('preserves top-level grid positions and rejects invalid or nested positions', () => {
  const icon = {
    id: 'a',
    type: 'link',
    title: 'A',
    url: 'https://example.test',
    position: { col: 4, row: 6 },
  };
  const layout = { pages: [[icon]] };
  expect(readLayoutBackup({ layout })).toMatchObject({ layout });
  expect(
    readLayoutBackup({ layout: { pages: [[{ ...icon, position: { col: -1, row: 0 } }]] } }),
  ).toEqual({ errorPath: 'layout.pages[0][0].position' });
  const folder = { id: 'folder', title: 'Folder', type: 'folder', children: [icon] };
  expect(readLayoutBackup({ layout: { pages: [[folder]] } })).toEqual({
    errorPath: 'layout.pages[0][0].children[0].position',
  });
});

it('restores city names and selected weather locations from a backup', () => {
  const widget = {
    id: 'weather',
    type: 'widget',
    title: '天气',
    widgetType: 'weather',
    widgetSize: 'large',
  };
  const cityOnly = { ...widget, widgetConfig: { widgetType: 'weather', city: 'Paris', unit: 'C' } };
  const location = { id: 2, name: 'Paris', admin1: 'Texas', latitude: 33.66, longitude: -95.56 };
  const manual = {
    ...cityOnly,
    id: 'manual',
    widgetConfig: { ...cityOnly.widgetConfig, locationMode: 'manual', location },
  };
  const layout = { pages: [[cityOnly, manual]] };
  expect(readLayoutBackup(JSON.parse(JSON.stringify({ layout })))).toMatchObject({ layout });
  expect(
    readLayoutBackup({
      layout: {
        pages: [
          [
            {
              ...manual,
              widgetConfig: { ...manual.widgetConfig, location: { ...location, longitude: 200 } },
            },
          ],
        ],
      },
    }),
  ).toEqual({ errorPath: 'layout.pages[0][0].widgetConfig.location' });
});

it('restores a mini calendar and a saved 2×2 date style', () => {
  const mini = {
    id: 'mini',
    type: 'widget',
    title: '日历',
    widgetType: 'calendar',
    widgetSize: 'mini',
  };
  const date = {
    ...mini,
    id: 'date',
    widgetSize: 'medium',
    widgetConfig: { widgetType: 'calendar', variant: 'date' },
  };
  const layout = { pages: [[mini, date]] };
  expect(readLayoutBackup(JSON.parse(JSON.stringify({ layout })))).toMatchObject({ layout });
});

it('accepts old media sizes and current variants in backups, but rejects invalid variants', () => {
  const item = {
    id: 'med',
    type: 'widget',
    title: 'Tune',
    widgetType: 'music',
    widgetSize: 'mini',
    widgetConfig: { widgetType: 'music', variant: 'vinyl' },
  };
  const layout = {
    pages: [
      [
        item,
        {
          ...item,
          id: 'radio-small',
          widgetType: 'radio',
          widgetSize: 'small',
          widgetConfig: { widgetType: 'radio', variant: 'artwork' },
        },
        {
          ...item,
          id: 'radio',
          widgetType: 'radio',
          widgetSize: 'medium',
          widgetConfig: { widgetType: 'radio', variant: 'waveform' },
        },
        {
          ...item,
          id: 'daily',
          widgetSize: 'medium',
          widgetConfig: { widgetType: 'music', variant: 'daily' },
        },
      ],
    ],
  };
  expect(readLayoutBackup({ layout })).toMatchObject({ layout });
  expect(
    readLayoutBackup({
      layout: {
        pages: [
          [
            {
              ...item,
              widgetConfig: { widgetType: 'music', variant: 'waveform' },
            },
          ],
        ],
      },
    }),
  ).toHaveProperty('errorPath', 'layout.pages[0][0].widgetConfig.variant');
});

it('round-trips P1 apps and only a medium continuation card with no private fields', () => {
  const apps = ['books', 'markdown', 'camera'].map((name) => ({
    id: 'app-' + name,
    title: name,
    type: 'app',
    icon: name,
  }));
  const tile = {
    id: 'continue',
    title: '继续阅读',
    type: 'widget',
    widgetSize: 'medium',
    widgetType: 'booksContinue',
    widgetConfig: { widgetType: 'booksContinue' },
  };
  const layout = { pages: [[...apps, tile]] };
  expect(readLayoutBackup({ layout })).toMatchObject({ layout });
  for (const widgetSize of ['mini', 'small', 'large', 'tall', 'xlarge']) {
    expect(readLayoutBackup({ layout: { pages: [[{ ...tile, widgetSize }]] } })).toEqual({
      errorPath: 'layout.pages[0][0].widgetSize',
    });
  }
  for (const key of ['bookId', 'title', 'handle', 'locator', 'cover']) {
    const widgetConfig = { ...tile.widgetConfig, [key]: 'private' };
    expect(readLayoutBackup({ layout: { pages: [[{ ...tile, widgetConfig }]] } })).toEqual({
      errorPath: 'layout.pages[0][0].widgetConfig',
    });
  }
});

it('strips the legacy widget config type field from older backups', () => {
  const weather = {
    id: 'weather',
    type: 'widget',
    title: 'Weather',
    widgetType: 'weather',
    widgetSize: 'xlarge',
    widgetConfig: { widgetType: 'weather', type: 'weather' },
  };
  const clock = {
    id: 'clock',
    type: 'widget',
    title: 'Clock',
    widgetType: 'clock',
    widgetSize: 'medium',
    widgetConfig: { widgetType: 'clock', type: 'clock', timezone: '' },
  };
  expect(
    readLayoutBackup(JSON.parse(JSON.stringify({ layout: { pages: [[weather, clock]] } }))),
  ).toEqual({
    layout: {
      pages: [
        [
          { ...weather, widgetConfig: { widgetType: 'weather' } },
          { ...clock, widgetConfig: { widgetType: 'clock', timezone: '' } },
        ],
      ],
    },
    itemCount: 2,
  });
  expect(
    readLayoutBackup({
      layout: { pages: [[{ ...weather, widgetConfig: { widgetType: 'weather', type: 'clock' } }]] },
    }),
  ).toEqual({ errorPath: 'layout.pages[0][0].widgetConfig' });
});

it('exports layouts without the legacy widget config type field', () => {
  const legacy = {
    pages: [
      [
        {
          id: 'weather',
          type: 'widget',
          title: 'Weather',
          widgetType: 'weather',
          widgetSize: 'xlarge',
          widgetConfig: { widgetType: 'weather', type: 'weather' },
        },
      ],
    ],
  } as unknown as DesktopLayout;
  const cleaned = stripLegacyWidgetConfigs(legacy);
  expect(cleaned.pages[0][0]?.widgetConfig).toEqual({ widgetType: 'weather' });
  expect(stripLegacyWidgetConfigs(cleaned)).toBe(cleaned);
});

it('backs up wooden fish presentation only, excluding local counters and mute state', () => {
  const config = { widgetType: 'woodenFish', tone: 'soft', feedback: 'plus' };
  const tile = {
    id: 'fish',
    type: 'widget',
    title: '电子木鱼',
    widgetSize: 'medium',
    widgetType: 'woodenFish',
    widgetConfig: config,
  };
  const backup = (changes: Record<string, unknown>) =>
    readLayoutBackup({
      layout: { pages: [[{ ...tile, widgetConfig: { ...config, ...changes } }]] },
    });
  expect(backup({})).toMatchObject({ layout: { pages: [[tile]] } });
  for (const [key, value] of Object.entries({
    tone: 'unknown',
    feedback: 'all',
  })) {
    expect(backup({ [key]: value })).toMatchObject({
      errorPath: 'layout.pages[0][0].widgetConfig.' + key,
    });
  }
  for (const extra of [{ total: 100 }, { muted: true }]) {
    expect(backup(extra)).toMatchObject({ errorPath: 'layout.pages[0][0].widgetConfig' });
  }
});
