/**
 * 浮动窗口几何。
 *
 * 转录自 `useFloatingWindow.tsx`（最小 420×360、视口边距 48px），并加入
 * `docs/baseline/tokens.md` §6 记录的各对话框默认尺寸。保持纯函数，
 * 使缩放行为可脱离浏览器单测。
 */

export const WINDOW_MIN_WIDTH = 420
export const WINDOW_MIN_HEIGHT = 360
/** 窗口必须离视口边缘多远，才始终可以抓住。 */
export const VIEWPORT_MARGIN = 48

export interface Viewport {
  width: number
  height: number
}

export interface WindowRect {
  x: number
  y: number
  width: number
  height: number
}

export interface WindowPlacement {
  initialRect: (viewport: Viewport) => WindowRect
  /** 紧凑对话框使用自己的尺寸规则，不适用浮动窗口最小值。 */
  compact?: boolean
}

export type ResizeHandle = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw'

function fitAxis(position: number, size: number, available: number, preferredMinimum: number) {
  const minimum = Math.min(preferredMinimum, available)
  const margin = Math.min(VIEWPORT_MARGIN, (available - minimum) / 2)
  const length = Math.min(Math.max(size, minimum), available - margin * 2)
  return { offset: Math.min(Math.max(position, margin), available - length - margin), length }
}

/** 在小屏幕上仍保持桌面最小值与边距，同时让浮动窗口能放下。 */
export function clampWindowRect(rect: WindowRect, viewport: Viewport): WindowRect {
  const horizontal = fitAxis(rect.x, rect.width, viewport.width, WINDOW_MIN_WIDTH)
  const vertical = fitAxis(rect.y, rect.height, viewport.height, WINDOW_MIN_HEIGHT)
  return { x: horizontal.offset, y: vertical.offset, width: horizontal.length, height: vertical.length }
}

/** 把拖动增量应用到窗口位置，再做边界约束。 */
export function moveWindowRect(rect: WindowRect, delta: { dx: number; dy: number }, viewport: Viewport): WindowRect {
  return clampWindowRect({ ...rect, x: rect.x + delta.dx, y: rect.y + delta.dy }, viewport)
}

/**
 * 应用一次缩放拖动。
 *
 * 每条边独立移动，对侧边保持固定。新宽高低于最小值时，
 * 移动的那条边停在边界，而不是让窗口突然跳变。
 */
export function resizeWindowRect(
  rect: WindowRect,
  handle: ResizeHandle,
  delta: { dx: number; dy: number },
  viewport: Viewport,
): WindowRect {
  let { x, y, width, height } = rect

  if (handle.includes('e')) {
    width = Math.max(WINDOW_MIN_WIDTH, width + delta.dx)
  }
  if (handle.includes('s')) {
    height = Math.max(WINDOW_MIN_HEIGHT, height + delta.dy)
  }
  if (handle.includes('w')) {
    const nextWidth = Math.max(WINDOW_MIN_WIDTH, width - delta.dx)
    x += width - nextWidth
    width = nextWidth
  }
  if (handle.includes('n')) {
    const nextHeight = Math.max(WINDOW_MIN_HEIGHT, height - delta.dy)
    y += height - nextHeight
    height = nextHeight
  }

  return clampWindowRect({ x, y, width, height }, viewport)
}

/** 原实现各对话框的尺寸偏好。 */
export const SETTINGS_WINDOW_SPEC = {
  /** `min(1152, innerWidth × 0.9)` */
  maxWidth: 1152,
  widthRatio: 0.9,
  /** 视口高度的 68% */
  heightRatio: 0.68,
} as const

export const EXPLORE_WINDOW_SPEC = {
  maxWidth: 900,
  widthInset: 96,
  heightRatio: 0.8,
} as const

export const AUTH_WINDOW_SPEC = {
  width: 384,
  /** `min(400, innerHeight − 96)` */
  maxHeight: 400,
  heightInset: 96,
} as const

export const PROFILE_WINDOW_SPEC = {
  width: 448,
  maxHeight: 720,
  heightInset: 96,
} as const

/** 把给定尺寸的窗口在视口中居中。 */
export function centredRect(width: number, height: number, viewport: Viewport): WindowRect {
  return {
    x: Math.round((viewport.width - width) / 2),
    y: Math.round((viewport.height - height) / 2),
    width,
    height,
  }
}

/** 设置对话框的默认几何。 */
export function settingsWindowRect(viewport: Viewport): WindowRect {
  const width = Math.min(SETTINGS_WINDOW_SPEC.maxWidth, Math.round(viewport.width * SETTINGS_WINDOW_SPEC.widthRatio))
  const height = Math.round(viewport.height * SETTINGS_WINDOW_SPEC.heightRatio)
  return clampWindowRect(centredRect(width, height, viewport), viewport)
}

/** 探索浏览器窗口的默认几何。 */
export function exploreWindowRect(viewport: Viewport): WindowRect {
  const width = Math.min(
    EXPLORE_WINDOW_SPEC.maxWidth,
    Math.max(0, viewport.width - EXPLORE_WINDOW_SPEC.widthInset),
  )
  const height = Math.round(viewport.height * EXPLORE_WINDOW_SPEC.heightRatio)
  return clampWindowRect(centredRect(width, height, viewport), viewport)
}

/** 登录对话框的默认几何。 */
export function authWindowRect(viewport: Viewport): WindowRect {
  const width = Math.min(AUTH_WINDOW_SPEC.width, viewport.width - VIEWPORT_MARGIN)
  const height = Math.min(AUTH_WINDOW_SPEC.maxHeight, viewport.height - AUTH_WINDOW_SPEC.heightInset)

  // 登录对话框是模态框，不是浮动窗口：不适用 420×360 的浮动最小值
  // （原实现的 AuthModal 宽 384）。只需保证位置在屏幕内。
  const rect = centredRect(width, height, viewport)
  return {
    x: Math.max(0, Math.min(rect.x, viewport.width - width)),
    y: Math.max(0, Math.min(rect.y, viewport.height - height)),
    width,
    height,
  }
}

/**
 * 全屏几何。退出时沿用记住的矩形，因此窗口会精确回到原处，
 * 而不是回到默认位置。
 */
export function toggleFullscreen(rect: WindowRect, viewport: Viewport): { rect: WindowRect; restored: WindowRect } {
  return {
    rect: { x: 0, y: 0, width: viewport.width, height: viewport.height },
    restored: rect,
  }
}

/** 层级策略：每次聚焦把窗口置顶，并设上限避免数值无限增长。 */
export const WINDOW_Z_BASE = 100

/** 个人资料对话框的默认几何，与原账号窗口一样居中。 */
export function profileWindowRect(viewport: Viewport): WindowRect {
  const width = Math.min(PROFILE_WINDOW_SPEC.width, viewport.width - VIEWPORT_MARGIN)
  const height = Math.min(PROFILE_WINDOW_SPEC.maxHeight, viewport.height - PROFILE_WINDOW_SPEC.heightInset)
  const rect = centredRect(width, height, viewport)
  return {
    x: Math.max(0, Math.min(rect.x, viewport.width - width)),
    y: Math.max(0, Math.min(rect.y, viewport.height - height)),
    width,
    height,
  }
}
