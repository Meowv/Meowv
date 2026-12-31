import type { DesktopItem } from '@/domain/desktop';
import { isWeatherWidgetType, type WidgetConfig, type WeatherWidgetType } from '@/domain/widget';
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

const musicVariants = ['artwork', 'daily'] as const;

const musicVariantIcons: Record<(typeof musicVariants)[number], UiIconName> = {
  artwork: 'music',
  daily: 'calendar',
};

const fishTones = ['classic', 'soft'] as const;
const fishFeedbacks = ['merit', 'plus', 'off'] as const;

const fishToneIcons: Record<(typeof fishTones)[number], UiIconName> = {
  classic: 'bell',
  soft: 'feather',
};

const fishFeedbackIcons: Record<(typeof fishFeedbacks)[number], UiIconName> = {
  merit: 'award',
  plus: 'add',
  off: 'hide',
};

const weatherUnits = ['C', 'F'] as const;

const weatherUnitIcons: Record<(typeof weatherUnits)[number], UiIconName> = {
  C: 'temperature-celsius',
  F: 'temperature-fahrenheit',
};

const poetryRefreshModes = ['period', 'daily', 'hourly', 'manual'] as const;

const poetryRefreshIcons: Record<(typeof poetryRefreshModes)[number], UiIconName> = {
  period: 'clock',
  daily: 'calendar',
  hourly: 'timer',
  manual: 'refresh',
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

function isMediumMusic(item: DesktopItem) {
  return (
    item.type === 'widget' &&
    item.widgetType === 'music' &&
    (item.widgetSize ?? 'medium') === 'medium'
  );
}

function currentMusicVariant(item: DesktopItem) {
  return item.widgetConfig?.widgetType === 'music' && item.widgetConfig.variant === 'daily'
    ? 'daily'
    : 'artwork';
}

function currentVariant(item: DesktopItem) {
  return item.widgetConfig?.widgetType === 'calendar' && item.widgetConfig.variant === 'date'
    ? 'date'
    : 'month';
}

function currentFishSettings(item: DesktopItem) {
  const config = item.widgetConfig?.widgetType === 'woodenFish' ? item.widgetConfig : undefined;
  return {
    tone: config?.tone === 'soft' ? ('soft' as const) : ('classic' as const),
    feedback: fishFeedbacks.find((value) => value === config?.feedback) ?? 'merit',
  };
}

function weatherType(item: DesktopItem): WeatherWidgetType | undefined {
  return item.type === 'widget' && isWeatherWidgetType(item.widgetType)
    ? item.widgetType
    : undefined;
}

function currentWeatherUnit(item: DesktopItem): (typeof weatherUnits)[number] {
  const config = item.widgetConfig;
  return config &&
    isWeatherWidgetType(config.widgetType) &&
    (config as WidgetConfig<WeatherWidgetType>).unit === 'F'
    ? 'F'
    : 'C';
}

export function widgetVariantMenu(item: DesktopItem, t: Translate): MenuEntry[] {
  if (weatherType(item)) {
    const current = currentWeatherUnit(item);
    return [
      {
        id: 'weather-unit',
        label: t('widget.weather.unit'),
        icon: 'temperature',
        children: weatherUnits.map((value) => ({
          id: 'weather-unit:' + value,
          label: t(value === 'C' ? 'widget.weather.celsius' : 'widget.weather.fahrenheit'),
          icon: weatherUnitIcons[value],
          checked: current === value,
        })),
      },
    ];
  }
  if (item.widgetType === 'woodenFish') {
    const current = currentFishSettings(item);
    return [
      {
        id: 'woodenFish-tone',
        label: t('widget.woodenFish.tone'),
        icon: 'volume',
        children: fishTones.map((value) => ({
          id: 'woodenFish-tone:' + value,
          label: t('widget.woodenFish.' + value),
          icon: fishToneIcons[value],
          checked: current.tone === value,
        })),
      },
      {
        id: 'woodenFish-feedback',
        label: t('widget.woodenFish.feedback'),
        icon: 'text-size',
        children: fishFeedbacks.map((value) => ({
          id: 'woodenFish-feedback:' + value,
          label: t('widget.woodenFish.' + value),
          icon: fishFeedbackIcons[value],
          checked: current.feedback === value,
        })),
      },
    ];
  }
  if (item.widgetType === 'poetry') {
    const config = item.widgetConfig?.widgetType === 'poetry' ? item.widgetConfig : undefined;
    const selected = config?.variant;
    const refresh = config?.refresh ?? 'period';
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
    entries.push({
      id: 'poetry-refresh',
      label: t('widget.poetry.refresh'),
      icon: 'refresh',
      children: poetryRefreshModes.map((mode) => ({
        id: 'poetry-refresh:' + mode,
        label: t('widget.poetry.' + mode),
        icon: poetryRefreshIcons[mode],
        checked: refresh === mode,
      })),
    });
    return entries;
  }
  if (isMediumMusic(item)) {
    const current = currentMusicVariant(item);
    return [
      {
        id: 'music-variant',
        label: t('media.appearance'),
        icon: 'show',
        children: musicVariants.map((variant) => ({
          id: 'music-variant:' + variant,
          label: t(variant === 'daily' ? 'music.daily' : 'widget.music.artwork'),
          icon: musicVariantIcons[variant],
          checked: current === variant,
        })),
      },
    ];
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
  const weather = weatherType(item);
  if (weather) {
    const unit = weatherUnits.find((value) => id === 'weather-unit:' + value);
    if (!unit || unit === currentWeatherUnit(item)) return;
    const base = item.widgetConfig?.widgetType === weather ? item.widgetConfig : undefined;
    return { ...base, widgetType: weather, unit } as WidgetConfig;
  }
  if (item.widgetType === 'woodenFish') {
    const current = currentFishSettings(item);
    const tone = fishTones.find((value) => id === 'woodenFish-tone:' + value);
    if (tone) {
      if (tone === current.tone) return;
      return { widgetType: 'woodenFish', tone, feedback: current.feedback } as const;
    }
    const feedback = fishFeedbacks.find((value) => id === 'woodenFish-feedback:' + value);
    if (feedback) {
      if (feedback === current.feedback) return;
      return { widgetType: 'woodenFish', tone: current.tone, feedback } as const;
    }
    return;
  }
  if (item.widgetType === 'poetry') {
    const config = item.widgetConfig?.widgetType === 'poetry' ? item.widgetConfig : undefined;
    const style = poetryVariants.find((value) => id === 'poetry-variant:' + value);
    if (style && item.widgetSize !== 'large') {
      if (style === (config?.variant ?? 'plain')) return;
      return {
        widgetType: 'poetry',
        variant: style,
        refresh: config?.refresh ?? 'period',
      } as const;
    }
    const refresh = poetryRefreshModes.find((value) => id === 'poetry-refresh:' + value);
    if (refresh) {
      if (refresh === (config?.refresh ?? 'period')) return;
      return { widgetType: 'poetry', variant: config?.variant ?? 'plain', refresh } as const;
    }
    return;
  }
  if (item.widgetType === 'music') {
    const variant = musicVariants.find((value) => id === 'music-variant:' + value);
    if (!variant || !isMediumMusic(item) || currentMusicVariant(item) === variant) return;
    return { widgetType: 'music', variant } as const;
  }
  const variant = variants.find((value) => id === `calendar-variant:${value}`);
  if (!variant || !isMediumCalendar(item) || currentVariant(item) === variant) return;
  return { widgetType: 'calendar', variant } as const;
}
