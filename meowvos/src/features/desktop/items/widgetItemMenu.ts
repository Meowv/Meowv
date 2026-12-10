import type { DesktopItem } from '@/domain/desktop';
import type { Translate } from '@/i18n';
import { getWidgetDefinition, isWidgetConfigurable } from '@/features/widgets';
import type { MenuEntry } from '@/shared/ui/contextMenu';

const variants = ['date', 'month'] as const;

export function canEditWidgetFromMenu(item: DesktopItem) {
  return (
    item.type === 'widget' &&
    getWidgetDefinition(item.widgetType)?.interaction?.contextMenuEdit !== false &&
    isWidgetConfigurable(item)
  );
}

function isMediumCalendar(item: DesktopItem) {
  return (
    item.type === 'widget' &&
    item.widgetType === 'calendar' &&
    (item.widgetSize ?? 'medium') === 'medium'
  );
}

function currentVariant(item: DesktopItem) {
  return item.widgetConfig?.widgetType === 'calendar' && item.widgetConfig.variant === 'date'
    ? 'date'
    : 'month';
}

export function calendarMenu(item: DesktopItem, t: Translate): MenuEntry[] {
  if (!isMediumCalendar(item)) return [];
  return [
    {
      id: 'calendar-variant',
      label: t('widget.calendar.variant'),
      children: variants.map((variant) => ({
        id: `calendar-variant:${variant}`,
        label: t(`widget.calendar.variant.${variant}`),
        checked: currentVariant(item) === variant,
      })),
    },
  ];
}

export function calendarConfigFromMenuId(id: string, item: DesktopItem) {
  const variant = variants.find((value) => id === `calendar-variant:${value}`);
  if (!variant || !isMediumCalendar(item) || currentVariant(item) === variant) return;
  return { widgetType: 'calendar', variant } as const;
}
