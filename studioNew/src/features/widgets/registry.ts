import { WIDGET_SIZE_MAP, type WidgetSize } from '@/domain/desktop';
import type { WidgetConfig, WidgetType } from '@/domain/widget';
import type { WidgetDefinition } from './contract';
import { clockDefinition } from './clock/definition';
import { calendarDefinition } from './calendar/definition';
import { countdownDefinition } from './countdown/definition';
import { weatherDefinition, weatherDailyDefinition, weatherDetailsDefinition } from './weather/definition';
import { stickyNoteDefinition } from './sticky-note/definition';
import { calculatorDefinition } from './calculator/definition';
import { weiboHotDefinition } from './weibo-hot/definition';

/** 网格布局按列 × 行显示。 */
export function widgetSizeLabel(size: WidgetSize): string {
  const { cols, rows } = WIDGET_SIZE_MAP[size];
  return `${cols}x${rows}`;
}

export const widgetDefinitions: { [T in WidgetType]: WidgetDefinition<T> } = {
  clock: clockDefinition,
  calendar: calendarDefinition,
  countdown: countdownDefinition,
  weather: weatherDefinition,
  weatherDetails: weatherDetailsDefinition,
  weatherDaily: weatherDailyDefinition,
  stickyNote: stickyNoteDefinition,
  calculator: calculatorDefinition,
  weiboHot: weiboHotDefinition,
};

export const WIDGET_REGISTRY: readonly WidgetDefinition[] = Object.values(widgetDefinitions).sort(
  (a, b) => a.meta.order - b.meta.order,
);

export const WIDGET_TYPES: readonly WidgetType[] = WIDGET_REGISTRY.map(({ type }) => type);

export function getWidgetDefinition(type: unknown): WidgetDefinition | undefined {
  if (typeof type !== 'string' || !Object.hasOwn(widgetDefinitions, type)) return undefined;
  return widgetDefinitions[type as WidgetType];
}

export function createDefaultConfig(type: WidgetType): WidgetConfig | undefined {
  return widgetDefinitions[type].config.default?.();
}

export function normalizeWidgetConfig(config: WidgetConfig): WidgetConfig {
  return getWidgetDefinition(config.widgetType)?.config.normalize?.(config) ?? config;
}

export function supportsSize(type: WidgetType, size: WidgetSize): boolean {
  return getWidgetDefinition(type)?.layout.sizes.includes(size) ?? false;
}
