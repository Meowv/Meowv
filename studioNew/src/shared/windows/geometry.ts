/**
 * Floating-window geometry.
 *
 * Transcribed from `useFloatingWindow.tsx` (min 420×360, viewport margin 48) plus the per-dialog
 * default sizes recorded in `docs/baseline/tokens.md` §6. Kept as pure functions so resize
 * behaviour can be unit-tested without a browser.
 */

export const WINDOW_MIN_WIDTH = 420
export const WINDOW_MIN_HEIGHT = 360
/** Distance a window must keep from the viewport edge so it stays grabbable. */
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
  /** Compact dialogs keep their own sizing rules instead of the floating-window minimum. */
  compact?: boolean
}

export type ResizeHandle = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw'

function fitAxis(position: number, size: number, available: number, preferredMinimum: number) {
  const minimum = Math.min(preferredMinimum, available)
  const margin = Math.min(VIEWPORT_MARGIN, (available - minimum) / 2)
  const length = Math.min(Math.max(size, minimum), available - margin * 2)
  return { offset: Math.min(Math.max(position, margin), available - length - margin), length }
}

/** Keep desktop minimums and margins while allowing floating windows to fit small screens. */
export function clampWindowRect(rect: WindowRect, viewport: Viewport): WindowRect {
  const horizontal = fitAxis(rect.x, rect.width, viewport.width, WINDOW_MIN_WIDTH)
  const vertical = fitAxis(rect.y, rect.height, viewport.height, WINDOW_MIN_HEIGHT)
  return { x: horizontal.offset, y: vertical.offset, width: horizontal.length, height: vertical.length }
}

/** Applies a drag delta to a window's position, then clamps. */
export function moveWindowRect(rect: WindowRect, delta: { dx: number; dy: number }, viewport: Viewport): WindowRect {
  return clampWindowRect({ ...rect, x: rect.x + delta.dx, y: rect.y + delta.dy }, viewport)
}

/**
 * Applies a resize drag.
 *
 * Each edge moves independently; the opposite edge stays pinned. When the new width/height would
 * fall below the minimum, the moving edge stops rather than the window jumping.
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

/** Window size preferences from the original dialogs. */
export const SETTINGS_WINDOW_SPEC = {
  /** `min(1152, innerWidth × 0.9)` */
  maxWidth: 1152,
  widthRatio: 0.9,
  /** 68% of viewport height */
  heightRatio: 0.68,
} as const

export const EXPLORE_WINDOW_SPEC = {
  maxWidth: 900,
  widthInset: 96,
  heightRatio: 0.8,
} as const

export const IT_TOOLS_WINDOW_SPEC = {
  maxWidth: 1152,
  minWidth: 720,
  widthRatio: 0.9,
  heightRatio: 0.78,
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

/** Centres a window of the given size in the viewport. */
export function centredRect(width: number, height: number, viewport: Viewport): WindowRect {
  return {
    x: Math.round((viewport.width - width) / 2),
    y: Math.round((viewport.height - height) / 2),
    width,
    height,
  }
}

/** Default geometry for the settings dialog. */
export function settingsWindowRect(viewport: Viewport): WindowRect {
  const width = Math.min(SETTINGS_WINDOW_SPEC.maxWidth, Math.round(viewport.width * SETTINGS_WINDOW_SPEC.widthRatio))
  const height = Math.round(viewport.height * SETTINGS_WINDOW_SPEC.heightRatio)
  return clampWindowRect(centredRect(width, height, viewport), viewport)
}

/** Default geometry for the Explore browser window. */
export function exploreWindowRect(viewport: Viewport): WindowRect {
  const width = Math.min(
    EXPLORE_WINDOW_SPEC.maxWidth,
    Math.max(0, viewport.width - EXPLORE_WINDOW_SPEC.widthInset),
  )
  const height = Math.round(viewport.height * EXPLORE_WINDOW_SPEC.heightRatio)
  return clampWindowRect(centredRect(width, height, viewport), viewport)
}

/** Default geometry for the embedded IT Tools window. */
export function itToolsWindowRect(viewport: Viewport): WindowRect {
  const width = Math.min(
    IT_TOOLS_WINDOW_SPEC.maxWidth,
    Math.max(IT_TOOLS_WINDOW_SPEC.minWidth, viewport.width * IT_TOOLS_WINDOW_SPEC.widthRatio),
  )
  const height = Math.round(viewport.height * IT_TOOLS_WINDOW_SPEC.heightRatio)
  return clampWindowRect(centredRect(width, height, viewport), viewport)
}

/** Default geometry for the auth dialog. */
export function authWindowRect(viewport: Viewport): WindowRect {
  const width = Math.min(AUTH_WINDOW_SPEC.width, viewport.width - VIEWPORT_MARGIN)
  const height = Math.min(AUTH_WINDOW_SPEC.maxHeight, viewport.height - AUTH_WINDOW_SPEC.heightInset)

  // The auth dialog is a modal, not a floating window: the 420×360 floating minimum does not apply
  // (the original's AuthModal is 384 wide). Only its position must stay on screen.
  const rect = centredRect(width, height, viewport)
  return {
    x: Math.max(0, Math.min(rect.x, viewport.width - width)),
    y: Math.max(0, Math.min(rect.y, viewport.height - height)),
    width,
    height,
  }
}

/**
 * Fullscreen geometry. Restoring uses the remembered rect, so leaving fullscreen returns the
 * window exactly where it was rather than to a default position.
 */
export function toggleFullscreen(rect: WindowRect, viewport: Viewport): { rect: WindowRect; restored: WindowRect } {
  return {
    rect: { x: 0, y: 0, width: viewport.width, height: viewport.height },
    restored: rect,
  }
}

/** Z-index policy: each focus brings a window to the front, capped to avoid unbounded growth. */
export const WINDOW_Z_BASE = 100

/** Default geometry for the profile dialog, centred like the original's account window. */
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
