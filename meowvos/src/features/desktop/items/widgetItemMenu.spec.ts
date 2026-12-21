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
