export const MINIMIZE_EFFECTS = ['off', 'genie', 'scale'] as const
export type MinimizeEffect = (typeof MINIMIZE_EFFECTS)[number]
export const TITLE_DOUBLE_CLICK_ACTIONS = ['fill', 'zoom', 'minimize', 'none'] as const
export type TitleDoubleClick = (typeof TITLE_DOUBLE_CLICK_ACTIONS)[number]

export const DOCK_MAGNIFICATION = { min: 1, max: 2.5, step: 0.1 } as const

export const DOCK_DEFAULTS = {
  dockSize: 44,
  dockMagnification: 1.8,
  dockMinimizeEffect: 'scale' as MinimizeEffect,
  titleDoubleClick: 'fill' as TitleDoubleClick,
  dockAutoHide: false,
  dockBounce: true,
  dockIndicators: true,
}

export type DockPreferences = typeof DOCK_DEFAULTS

export function dockMetrics(size: number) {
  const button = size + Math.round(size / 4)
  const padding = Math.round(size / 6)
  return { button, padding, gap: Math.round(size / 7), inset: button + padding * 2 + 24 }
}
