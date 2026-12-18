import { APPS_APP_ID } from './systemApps';

export const DOCK_PIN_LIMIT = 64;
export const DOCK_REVEAL_EDGE_PX = 24;

/** 保留原顺序和应用中心；旧数据溢出时只舍弃尾部多余的固定项。 */
export function normalizeDockPins(pins: readonly string[]): string[] {
  const unique = [...new Set(pins.filter(Boolean))];
  if (!unique.includes(APPS_APP_ID)) unique.unshift(APPS_APP_ID);
  const next = unique.slice(0, DOCK_PIN_LIMIT);
  if (!next.includes(APPS_APP_ID)) next[DOCK_PIN_LIMIT - 1] = APPS_APP_ID;
  return next;
}

export const MINIMIZE_EFFECTS = ['off', 'genie', 'scale'] as const;
export type MinimizeEffect = (typeof MINIMIZE_EFFECTS)[number];
export const TITLE_DOUBLE_CLICK_ACTIONS = ['fill', 'zoom', 'minimize', 'none'] as const;
export type TitleDoubleClick = (typeof TITLE_DOUBLE_CLICK_ACTIONS)[number];

export const DOCK_SIZE = { min: 24, max: 32, step: 2 } as const;
export const DOCK_MAGNIFICATION = { min: 1, max: 2.5, step: 0.1 } as const;

export const DOCK_DEFAULTS = {
  dockSize: DOCK_SIZE.max as number,
  dockMagnification: 1.8,
  dockMinimizeEffect: 'scale' as MinimizeEffect,
  titleDoubleClick: 'fill' as TitleDoubleClick,
  dockAutoHide: false,
  dockBounce: true,
  dockIndicators: true,
};

export type DockPreferences = typeof DOCK_DEFAULTS;

export function dockMetrics(size: number) {
  const button = size + Math.round(size * 0.14);
  const padding = Math.max(4, Math.round(size * 0.15));
  return {
    button,
    padding,
    gap: Math.max(4, Math.round(size * 0.16)),
    radius: Math.round(size * 0.29 + 5),
    separator: Math.round(size * 0.36),
    indicator: Math.min(7, Math.max(3, Math.round(size * 0.065))),
    inset: button + padding * 2 + 24,
  };
}
