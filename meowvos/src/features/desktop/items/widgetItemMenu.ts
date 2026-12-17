import type { DesktopItem } from '@/domain/desktop';
import type { Translate } from '@/i18n';
import { getWidgetDefinition, isWidgetConfigurable } from '@/features/widgets';
import type { MenuEntry } from '@/shared/ui/contextMenu';
import type { UiIconName } from '@/shared/icons/types';

const variants = ['date', 'month'] as const;

const variantIcons: Record<(typeof variants)[number], UiIconName> = {
  date: 'calendar',
  month: 'calendar-month',
};

export function canEditWidgetFromMenu(item: DesktopItem) {
  return (
    item.type === 'widget' &&
    getWidgetDefinition(item.widgetType)?.interaction?.contextMenuEdit !== false &&
    isWidgetConfigurable(item)
  );
}

export function widgetEditMenuLabel(item: DesktopItem, t: Translate): string {
  return t(item.widgetType === 'countdown' ? 'widget.countdown.edit' : 'widget.editWidget');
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
      icon: 'show',
      children: variants.map((variant) => ({
        id: `calendar-variant:${variant}`,
        label: t(`widget.calendar.variant.${variant}`),
        icon: variantIcons[variant],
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
