import { describe, expect, it } from 'vitest';
import {
  WIDGET_REGISTRY,
  WIDGET_TYPES,
  createDefaultConfig,
  getWidgetDefinition,
  normalizeWidgetConfig,
  supportsSize,
  widgetDefinitions,
} from './registry';
import { WIDGET_SIZES } from '@/domain/desktop';
import { readStickyNoteConfig, type WidgetType } from '@/domain/widget';
import { APP_ICON_NAMES } from '@/shared/icons/registry/apps';

/**
 * 注册表测试。
 *
 * 验收标准是“注册表恰好包含已登记的类型”。这里连同各类型尺寸列表一起硬断言，
 * 因为悄悄多出的类型或未声明的尺寸都会改变布局语言。
 */

/** 各类型真实支持的尺寸，来自 docs/baseline/behavior.md §2。 */
const EXPECTED_SIZES: Record<WidgetType, string[]> = {
  poetry: ['medium', 'large'],
  calendar: ['mini', 'small', 'medium'],
  clock: ['mini', 'small', 'medium'],
  countdown: ['mini', 'small', 'medium'],
  weather: ['small', 'medium', 'large', 'xlarge', 'tall'],
  weatherDetails: ['medium'],
  weatherDaily: ['medium'],
  stickyNote: ['small', 'medium', 'large'],
  calculator: ['small'],
  woodenFish: ['medium'],
  weiboHot: ['medium', 'large', 'tall', 'xlarge'],
  camera: ['medium', 'large'],
  booksContinue: ['medium'],
  radio: ['medium'],
  music: ['medium', 'large'],
};

describe('WIDGET_REGISTRY', () => {
  it('contains exactly the registered types', () => {
    expect(WIDGET_REGISTRY).toHaveLength(Object.keys(EXPECTED_SIZES).length);
    expect(WIDGET_REGISTRY.map((definition) => definition.type).sort()).toEqual(
      Object.keys(EXPECTED_SIZES).sort(),
    );
  });

  it('does not contain aiAgent or any AI type', () => {
    const types = WIDGET_REGISTRY.map((definition) => definition.type as string);
    for (const banned of ['aiAgent', 'ai', 'aiAssistant', 'mcp']) {
      expect(types, banned).not.toContain(banned);
    }
  });

  it('declares the real supported sizes for every type', () => {
    for (const definition of WIDGET_REGISTRY) {
      expect(definition.layout.sizes, definition.type).toEqual(EXPECTED_SIZES[definition.type]);
    }
  });

  it('provides async loaders and unique sizes for every registered type', () => {
    for (const definition of WIDGET_REGISTRY) {
      expect(definition.card).toBeTypeOf('function');
      if (definition.detail) expect(definition.detail.load).toBeTypeOf('function');
      expect(new Set(definition.layout.sizes).size).toBe(definition.layout.sizes.length);
    }
  });

  it('only declares sizes that the grid understands', () => {
    for (const definition of WIDGET_REGISTRY) {
      for (const size of definition.layout.sizes) {
        expect(WIDGET_SIZES, `${definition.type}/${size}`).toContain(size);
      }
    }
  });

  it('offers a default size that the type actually supports', () => {
    for (const definition of WIDGET_REGISTRY) {
      expect(definition.layout.sizes, definition.type).toContain(definition.layout.defaultSize);
    }
  });

  it('gives every type a unique order and a valid icon and translation key', () => {
    expect(new Set(WIDGET_REGISTRY.map(({ meta }) => meta.order)).size).toBe(
      WIDGET_REGISTRY.length,
    );
    expect([...WIDGET_REGISTRY].sort((a, b) => a.meta.order - b.meta.order)[0]?.type).toBe(
      'weather',
    );
    expect(WIDGET_REGISTRY.map(({ type }) => type)).toEqual([
      'weather',
      'weatherDetails',
      'weatherDaily',
      'clock',
      'calendar',
      'poetry',
      'countdown',
      'stickyNote',
      'calculator',
      'woodenFish',
      'music',
      'radio',
      'camera',
      'booksContinue',
      'weiboHot',
    ]);
    expect(widgetDefinitions.weatherDetails.meta.icon).toBe(widgetDefinitions.weather.meta.icon);
    expect(widgetDefinitions.weatherDaily.meta.icon).toBe(widgetDefinitions.weather.meta.icon);
    for (const definition of WIDGET_REGISTRY) {
      expect(APP_ICON_NAMES, definition.type).toContain(definition.meta.icon);
      expect(definition.meta.labelKey, definition.type).toMatch(/^widget\./);
    }
  });

  it('gives each remote widget a data source and each local one none', () => {
    for (const definition of WIDGET_REGISTRY) {
      expect(['local', 'remote', 'platform']).toContain(definition.meta.source);
    }
    expect(getWidgetDefinition('weather')?.meta.source).toBe('remote');
    expect(getWidgetDefinition('clock')?.meta.source).toBe('local');
  });

  it('looks up by type and returns undefined for unknown input', () => {
    expect(getWidgetDefinition('weiboHot')?.meta.labelKey).toBe('widget.weiboHot');
    expect(getWidgetDefinition('nope' as WidgetType)).toBeUndefined();
  });

  it('renders weiboHot only inside the desktop list', () => {
    expect(getWidgetDefinition('weiboHot')?.detail).toBeUndefined();
  });

  it('offers a time zone editor for the clock', () => {
    expect(getWidgetDefinition('clock')?.configEditor).toBeDefined();
  });

  it('answers size support consistently with the size list', () => {
    expect(supportsSize('calculator', 'small')).toBe(true);
    // 原实现从未提供更大的计算器磁贴。
    expect(supportsSize('calculator', 'medium')).toBe(false);
    expect(supportsSize('weiboHot', 'tall')).toBe(true);
    expect(supportsSize('weiboHot', 'small')).toBe(false);
    expect(supportsSize('radio', 'large')).toBe(false);
  });
});

describe('createDefaultConfig', () => {
  it('sets the discriminator when a widget can be created without a reference', () => {
    for (const type of WIDGET_TYPES) {
      if (type === 'stickyNote') expect(createDefaultConfig(type)).toBeUndefined();
      else expect(createDefaultConfig(type)?.widgetType, type).toBe(type);
    }
  });

  it('offers only single-note Stickies presets', () => {
    expect(widgetDefinitions.stickyNote.gallery?.presets?.map((preset) => preset.id)).toEqual([
      'note-medium',
      'note-small',
      'note-large',
    ]);
  });

  it('gives a countdown a target roughly 30 days out', () => {
    const config = createDefaultConfig('countdown') as { targetDate: string };
    const days = (new Date(config.targetDate).getTime() - Date.now()) / 86_400_000;
    expect(days).toBeGreaterThan(29);
    expect(days).toBeLessThan(31);
  });

  it('gives weather a unit and an empty city (auto-detect)', () => {
    expect(createDefaultConfig('weather')).toMatchObject({ city: '', unit: 'C' });
  });
});

it('validates Stickies references and never includes note content in a widget config', () => {
  const single = {
    widgetType: 'stickyNote',
    mode: 'single',
    noteId: '00000000-0000-4000-8000-000000000001',
  };
  expect(readStickyNoteConfig({ ...single, content: 'private' }, 'small')).toEqual(single);
  expect(readStickyNoteConfig({ ...single, noteId: 'missing' }, 'medium')).toBeUndefined();
  expect(
    readStickyNoteConfig({ widgetType: 'stickyNote', mode: 'recent' }, 'large'),
  ).toBeUndefined();
});

it('preserves explicit calendar styles and defaults old or invalid styles to month', () => {
  expect(normalizeWidgetConfig({ widgetType: 'calendar' })).toEqual(
    createDefaultConfig('calendar'),
  );
  expect(normalizeWidgetConfig({ widgetType: 'calendar', variant: 'date' })).toMatchObject({
    variant: 'date',
  });
  expect(
    normalizeWidgetConfig({ widgetType: 'calendar', variant: 'invalid' as never }),
  ).toMatchObject({ variant: 'month' });
});

it('exposes only four media presets and preserves daily discovery', () => {
  expect(widgetDefinitions.music.gallery?.presets?.map(({ id }) => id)).toEqual([
    'music-player',
    'music-daily',
    'music-wide-vinyl',
  ]);
  expect(widgetDefinitions.radio.gallery?.presets?.map(({ id }) => id)).toEqual(['radio-waveform']);
  expect(normalizeWidgetConfig({ widgetType: 'music', variant: 'vinyl' }, 'small')).toMatchObject({
    variant: 'artwork',
  });
  expect(
    normalizeWidgetConfig({ widgetType: 'music', variant: 'artwork' }, 'medium'),
  ).toMatchObject({ variant: 'artwork' });
  for (const type of ['music', 'radio'] as const) expect(supportsSize(type, 'small')).toBe(false);
  const daily = { widgetType: 'music', variant: 'daily' } as const;
  expect(normalizeWidgetConfig(daily, 'medium')).toBe(daily);
  expect(normalizeWidgetConfig(daily, 'large')).toMatchObject({ variant: 'vinyl' });
  expect(
    normalizeWidgetConfig({ widgetType: 'radio', variant: 'waveform' }, 'small'),
  ).toMatchObject({ variant: 'waveform' });
});
