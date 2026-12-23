import { getSystemApp } from '@/domain/systemApps';
import type { FeatureApp } from '@/contracts/feature';
import { WIDGET_SIZE_MAP, type WidgetSize } from '@/domain/desktop';
import type { WidgetConfig, WidgetType } from '@/domain/widget';
import type { WidgetDefinition } from './contract';
import { poetryDefinition } from './poetry/definition';
import { clockDefinition } from './clock/definition';
import { calendarDefinition } from './calendar/definition';
import { countdownDefinition } from './countdown/definition';
import {
  weatherDefinition,
  weatherDailyDefinition,
  weatherDetailsDefinition,
} from './weather/definition';
import { stickyNoteDefinition } from './sticky-note/definition';
import { woodenFishDefinition } from './wooden-fish/definition';
import { calculatorDefinition } from './calculator/definition';
import { weiboHotDefinition } from './weibo-hot/definition';
import { radioDefinition } from './radio/definition';
import { cameraDefinition } from './camera/definition';
import { booksContinueDefinition } from './books-continue/definition';
import { musicDefinition } from './music/definition';

/** 网格布局按列 × 行显示。 */
export function widgetSizeLabel(size: WidgetSize): string {
  const { cols, rows } = WIDGET_SIZE_MAP[size];
  return `${cols}x${rows}`;
}

export const widgetDefinitions: { [T in WidgetType]: WidgetDefinition<T> } = {
  clock: clockDefinition,
  calendar: calendarDefinition,
  poetry: poetryDefinition,
  countdown: countdownDefinition,
  weather: weatherDefinition,
  weatherDetails: weatherDetailsDefinition,
  weatherDaily: weatherDailyDefinition,
  stickyNote: stickyNoteDefinition,
  calculator: calculatorDefinition,
  woodenFish: woodenFishDefinition,
  weiboHot: weiboHotDefinition,
  radio: radioDefinition,
  music: musicDefinition,
  camera: cameraDefinition,
  booksContinue: booksContinueDefinition,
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

export function normalizeWidgetConfig(config: WidgetConfig, size?: WidgetSize): WidgetConfig {
  const legacy = config as unknown as Record<string, unknown>;
  if (legacy.type === config.widgetType) {
    const { type: _legacy, ...rest } = legacy;
    config = rest as unknown as WidgetConfig;
  }
  return getWidgetDefinition(config.widgetType)?.config.normalize?.(config, size) ?? config;
}

export function supportsSize(type: WidgetType, size: WidgetSize): boolean {
  return getWidgetDefinition(type)?.layout.sizes.includes(size) ?? false;
}

export function normalizeWidgetSize(type: WidgetType, size?: WidgetSize): WidgetSize {
  const layout = widgetDefinitions[type].layout;
  return size && layout.sizes.includes(size) ? size : layout.defaultSize;
}

/** 有独立详情的小组件应用，和其他内置窗口使用同一注册入口。 */
export const widgetAppFeature: FeatureApp = {
  id: 'widget-apps',
  windows: WIDGET_REGISTRY.flatMap(({ appId, detail }) => {
    const app = appId && getSystemApp(appId);
    if (!app || !detail) return [];
    return [
      {
        id: app.windowId,
        titleKey: app.titleKey,
        load: detail.load,
        placement: detail.placement,
        floating: true,
        desktopApp: true,
      },
    ];
  }),
};

export function widgetAppDefinition(windowId: string): WidgetDefinition | undefined {
  return WIDGET_REGISTRY.find(
    ({ appId, detail }) => detail && appId && getSystemApp(appId)?.windowId === windowId,
  );
}
