import { expect, it } from 'vitest';
import { defaultT } from '@/i18n';
import type { DesktopItem } from '@/domain/desktop';
import {
  canEditWidgetFromMenu,
  widgetVariantMenu,
  widgetVariantFromMenuId,
} from './widgetItemMenu';
it('keeps the poetry refresh preference when changing the 2×2 style and omits styles on 4×2', () => {
  const item: DesktopItem = {
    id: 'p',
    type: 'widget',
    title: '',
    widgetType: 'poetry',
    widgetSize: 'medium',
    widgetConfig: { widgetType: 'poetry', refresh: 'manual', variant: 'plain' },
  };
  const entries = widgetVariantMenu(item, defaultT);
  expect(entries.map((entry) => entry.id)).toEqual([
    'poetry-copy',
    'poetry-variant',
    'poetry-refresh',
  ]);
  expect(
    entries
      .find((entry) => entry.id === 'poetry-refresh')
      ?.children?.map(({ id, checked }) => [id, checked]),
  ).toEqual([
    ['poetry-refresh:period', false],
    ['poetry-refresh:daily', false],
    ['poetry-refresh:hourly', false],
    ['poetry-refresh:manual', true],
  ]);
  expect(canEditWidgetFromMenu(item)).toBe(false);
  expect(widgetVariantFromMenuId('poetry-variant:vertical', item)).toEqual({
    widgetType: 'poetry',
    refresh: 'manual',
    variant: 'vertical',
  });
  expect(widgetVariantFromMenuId('poetry-refresh:hourly', item)).toEqual({
    widgetType: 'poetry',
    variant: 'plain',
    refresh: 'hourly',
  });
  expect(widgetVariantFromMenuId('poetry-refresh:manual', item)).toBeUndefined();
  expect(widgetVariantFromMenuId('calendar-variant:date', item)).toBeUndefined();
  item.widgetSize = 'large';
  expect(widgetVariantMenu(item, defaultT).map((entry) => entry.id)).toEqual([
    'poetry-copy',
    'poetry-refresh',
  ]);
  expect(widgetVariantFromMenuId('poetry-variant:vertical', item)).toBeUndefined();
  expect(widgetVariantFromMenuId('poetry-refresh:daily', item)).toEqual({
    widgetType: 'poetry',
    variant: 'plain',
    refresh: 'daily',
  });
});
it('offers the wooden fish tone and feedback directly in the context menu', () => {
  const item: DesktopItem = {
    id: 'fish',
    type: 'widget',
    title: '电子木鱼',
    widgetType: 'woodenFish',
    widgetSize: 'medium',
    widgetConfig: { widgetType: 'woodenFish', tone: 'classic', feedback: 'merit' },
  };
  expect(canEditWidgetFromMenu(item)).toBe(false);
  const entries = widgetVariantMenu(item, defaultT);
  expect(entries.map((entry) => entry.id)).toEqual(['woodenFish-tone', 'woodenFish-feedback']);
  expect(entries[0]?.children?.map(({ id, icon, checked }) => [id, icon, checked])).toEqual([
    ['woodenFish-tone:classic', 'bell', true],
    ['woodenFish-tone:soft', 'feather', false],
  ]);
  expect(entries[1]?.children?.map(({ id, icon, checked }) => [id, icon, checked])).toEqual([
    ['woodenFish-feedback:merit', 'award', true],
    ['woodenFish-feedback:plus', 'add', false],
    ['woodenFish-feedback:off', 'hide', false],
  ]);
  expect(widgetVariantFromMenuId('woodenFish-tone:soft', item)).toEqual({
    widgetType: 'woodenFish',
    tone: 'soft',
    feedback: 'merit',
  });
  expect(widgetVariantFromMenuId('woodenFish-feedback:off', item)).toEqual({
    widgetType: 'woodenFish',
    tone: 'classic',
    feedback: 'off',
  });
  expect(widgetVariantFromMenuId('woodenFish-tone:classic', item)).toBeUndefined();
  expect(widgetVariantFromMenuId('woodenFish-feedback:merit', item)).toBeUndefined();
  item.widgetConfig = { widgetType: 'woodenFish', tone: 'soft', feedback: 'plus' };
  expect(widgetVariantFromMenuId('woodenFish-tone:classic', item)).toEqual({
    widgetType: 'woodenFish',
    tone: 'classic',
    feedback: 'plus',
  });
  expect(widgetVariantFromMenuId('woodenFish-feedback:merit', item)).toEqual({
    widgetType: 'woodenFish',
    tone: 'soft',
    feedback: 'merit',
  });
});
it('offers the music style directly in the context menu on medium widgets only', () => {
  const item: DesktopItem = {
    id: 'music',
    type: 'widget',
    title: '音乐',
    widgetType: 'music',
    widgetSize: 'medium',
    widgetConfig: { widgetType: 'music', variant: 'artwork' },
  };
  expect(canEditWidgetFromMenu(item)).toBe(false);
  const entries = widgetVariantMenu(item, defaultT);
  expect(entries.map(({ id, icon, label }) => [id, icon, label])).toEqual([
    ['music-variant', 'show', '显示内容'],
  ]);
  expect(
    entries[0]?.children?.map(({ id, icon, label, checked }) => [id, icon, label, checked]),
  ).toEqual([
    ['music-variant:artwork', 'music', '当前播放', true],
    ['music-variant:daily', 'calendar', '每日推荐', false],
  ]);
  expect(widgetVariantFromMenuId('music-variant:daily', item)).toEqual({
    widgetType: 'music',
    variant: 'daily',
  });
  expect(widgetVariantFromMenuId('music-variant:artwork', item)).toBeUndefined();
  item.widgetConfig = { widgetType: 'music', variant: 'daily' };
  expect(widgetVariantFromMenuId('music-variant:artwork', item)).toEqual({
    widgetType: 'music',
    variant: 'artwork',
  });
  expect(widgetVariantFromMenuId('music-variant:daily', item)).toBeUndefined();
  item.widgetSize = 'large';
  expect(widgetVariantMenu(item, defaultT)).toEqual([]);
  expect(widgetVariantFromMenuId('music-variant:artwork', item)).toBeUndefined();
});
it('offers the weather unit in the context menu', () => {
  const item: DesktopItem = {
    id: 'weather',
    type: 'widget',
    title: '天气',
    widgetType: 'weather',
    widgetSize: 'medium',
    widgetConfig: { widgetType: 'weather', city: '武汉', unit: 'C' },
  };
  const entries = widgetVariantMenu(item, defaultT);
  expect(entries.map(({ id, icon, label }) => [id, icon, label])).toEqual([
    ['weather-unit', 'temperature', '温度单位'],
  ]);
  expect(
    entries[0]?.children?.map(({ id, icon, label, checked }) => [id, icon, label, checked]),
  ).toEqual([
    ['weather-unit:C', 'temperature-celsius', '摄氏度', true],
    ['weather-unit:F', 'temperature-fahrenheit', '华氏度', false],
  ]);
  expect(widgetVariantFromMenuId('weather-unit:F', item)).toEqual({
    widgetType: 'weather',
    city: '武汉',
    unit: 'F',
  });
  expect(widgetVariantFromMenuId('weather-unit:C', item)).toBeUndefined();
  item.widgetType = 'weatherDetails';
  item.widgetConfig = { widgetType: 'weatherDetails', unit: 'F' };
  expect(widgetVariantFromMenuId('weather-unit:C', item)).toEqual({
    widgetType: 'weatherDetails',
    unit: 'C',
  });
});
