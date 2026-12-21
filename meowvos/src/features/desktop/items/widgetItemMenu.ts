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

const poetryVariants = ['plain', 'vertical'] as const;

const poetryVariantIcons: Record<(typeof poetryVariants)[number], UiIconName> = {
  plain: 'article',
  vertical: 'layout-columns',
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

export function widgetVariantMenu(item: DesktopItem, t: Translate): MenuEntry[] {
  if (item.widgetType === 'poetry') {
    const selected =
      item.widgetConfig?.widgetType === 'poetry' ? item.widgetConfig.variant : undefined;
    const entries: MenuEntry[] = [
      { id: 'poetry-copy', label: t('widget.poetry.copy'), icon: 'copy' },
    ];
    if (item.widgetSize !== 'large')
      entries.push({
        id: 'poetry-variant',
        label: t('widget.poetry.style'),
        icon: 'show',
        children: poetryVariants.map((variant) => ({
          id: 'poetry-variant:' + variant,
          label: t('widget.poetry.' + variant),
          icon: poetryVariantIcons[variant],
          checked: (selected ?? 'plain') === variant,
        })),
      });
    return entries;
  }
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

export function widgetVariantFromMenuId(id: string, item: DesktopItem) {
  if (item.widgetType === 'poetry' && item.widgetSize !== 'large') {
    const style = poetryVariants.find((value) => id === 'poetry-variant:' + value);
    const config = item.widgetConfig?.widgetType === 'poetry' ? item.widgetConfig : undefined;
    if (!style || style === (config?.variant ?? 'plain')) return;
    return { widgetType: 'poetry', variant: style, refresh: config?.refresh ?? 'period' } as const;
  }
  const variant = variants.find((value) => id === `calendar-variant:${value}`);
  if (!variant || !isMediumCalendar(item) || currentVariant(item) === variant) return;
  return { widgetType: 'calendar', variant } as const;
}
