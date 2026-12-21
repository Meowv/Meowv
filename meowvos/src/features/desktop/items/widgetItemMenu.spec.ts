import { expect, it } from 'vitest';
import { defaultT } from '@/i18n';
import type { DesktopItem } from '@/domain/desktop';
import { widgetVariantMenu, widgetVariantFromMenuId } from './widgetItemMenu';
it('keeps the poetry refresh preference when changing the 2×2 style and omits styles on 4×2', () => {
  const item: DesktopItem = {
    id: 'p',
    type: 'widget',
    title: '',
    widgetType: 'poetry',
    widgetSize: 'medium',
    widgetConfig: { widgetType: 'poetry', refresh: 'manual', variant: 'plain' },
  };
  expect(widgetVariantMenu(item, defaultT).map((entry) => entry.id)).toEqual([
    'poetry-copy',
    'poetry-variant',
  ]);
  expect(widgetVariantFromMenuId('poetry-variant:vertical', item)).toEqual({
    widgetType: 'poetry',
    refresh: 'manual',
    variant: 'vertical',
  });
  expect(widgetVariantFromMenuId('calendar-variant:date', item)).toBeUndefined();
  item.widgetSize = 'large';
  expect(widgetVariantMenu(item, defaultT).map((entry) => entry.id)).toEqual(['poetry-copy']);
  expect(widgetVariantFromMenuId('poetry-variant:vertical', item)).toBeUndefined();
});
