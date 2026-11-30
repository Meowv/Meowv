import { describe, expect, it } from 'vitest'
import {
  AUTH_WINDOW_SPEC,
  SETTINGS_WINDOW_SPEC,
  VIEWPORT_MARGIN,
  WINDOW_MIN_HEIGHT,
  WINDOW_MIN_WIDTH,
  authWindowRect,
  clampWindowRect,
  exploreWindowRect,
  itToolsWindowRect,
  profileWindowRect,
  PROFILE_WINDOW_SPEC,
  moveWindowRect,
  resizeWindowRect,
  settingsWindowRect,
  toggleFullscreen,
  type WindowRect,
} from '@/shared/windows/geometry'

/**
 * Window geometry tests.
 *
 * Ported constants: minimum 420×360 and a 48px viewport margin. The edge cases matter because a
 * window that cannot be reached is unrecoverable without reloading the app.
 */

const VIEWPORT = { width: 1920, height: 1080 }
const BASE: WindowRect = { x: 200, y: 150, width: 800, height: 600 }

describe('clampWindowRect', () => {
  it('keeps an in-bounds window untouched', () => {
    expect(clampWindowRect(BASE, VIEWPORT)).toEqual(BASE)
  })

  it('enforces the minimum size', () => {
    const clamped = clampWindowRect({ x: 10, y: 10, width: 100, height: 100 }, VIEWPORT)
    expect(clamped.width).toBe(WINDOW_MIN_WIDTH)
    expect(clamped.height).toBe(WINDOW_MIN_HEIGHT)
  })

  it('pulls a window back inside the viewport', () => {
    const clamped = clampWindowRect({ x: 5000, y: 5000, width: 800, height: 600 }, VIEWPORT)
    expect(clamped.x).toBe(VIEWPORT.width - 800 - VIEWPORT_MARGIN)
    expect(clamped.y).toBe(VIEWPORT.height - 600 - VIEWPORT_MARGIN)
  })

  it('never places a window at a negative offset', () => {
    const clamped = clampWindowRect({ x: -500, y: -500, width: 800, height: 600 }, VIEWPORT)
    expect(clamped.x).toBeGreaterThanOrEqual(0)
    expect(clamped.y).toBeGreaterThanOrEqual(0)
  })

  it('shrinks the window instead of pushing it off a small viewport', () => {
    const clamped = clampWindowRect({ x: 0, y: 0, width: 2000, height: 2000 }, { width: 500, height: 400 })
    expect(clamped.width).toBeLessThanOrEqual(500)
    expect(clamped.height).toBeLessThanOrEqual(400)
    expect(clamped.x).toBeGreaterThanOrEqual(0)
    expect(clamped.y).toBeGreaterThanOrEqual(0)
  })

  it('fits a viewport smaller than the desktop minimums', () => {
    const clamped = clampWindowRect(BASE, { width: 300, height: 300 })
    expect(clamped).toEqual({ x: 0, y: 0, width: 300, height: 300 })
  })
})

describe('moveWindowRect', () => {
  it('applies the delta and clamps', () => {
    const moved = moveWindowRect(BASE, { dx: 100, dy: 50 }, VIEWPORT)
    expect(moved.x).toBe(300)
    expect(moved.y).toBe(200)
  })

  it('cannot be dragged out of the viewport', () => {
    const moved = moveWindowRect(BASE, { dx: 10000, dy: 10000 }, VIEWPORT)
    expect(moved.x).toBe(VIEWPORT.width - BASE.width - VIEWPORT_MARGIN)
  })
})

describe('resizeWindowRect', () => {
  it('grows from the south-east corner without moving', () => {
    const resized = resizeWindowRect(BASE, 'se', { dx: 100, dy: 50 }, VIEWPORT)
    expect(resized).toMatchObject({ x: BASE.x, y: BASE.y, width: 900, height: 650 })
  })

  it('pins the opposite edge when dragging the north-west corner', () => {
    const resized = resizeWindowRect(BASE, 'nw', { dx: 50, dy: 40 }, VIEWPORT)
    expect(resized.x).toBe(BASE.x + 50)
    expect(resized.y).toBe(BASE.y + 40)
    expect(resized.width).toBe(BASE.width - 50)
    expect(resized.height).toBe(BASE.height - 40)
  })

  it('stops at the minimum size instead of inverting', () => {
    const resized = resizeWindowRect(BASE, 'e', { dx: -10000, dy: 0 }, VIEWPORT)
    expect(resized.width).toBe(WINDOW_MIN_WIDTH)
  })

  it('does not move the origin when the west edge hits the minimum', () => {
    const resized = resizeWindowRect(BASE, 'w', { dx: 10000, dy: 0 }, VIEWPORT)
    expect(resized.width).toBe(WINDOW_MIN_WIDTH)
    // The origin advanced by exactly the amount the width lost.
    expect(resized.x).toBe(BASE.x + BASE.width - WINDOW_MIN_WIDTH)
  })
})

describe('default sizes', () => {
  it('sizes the settings dialog to 90% width capped at 1152, 68% height', () => {
    const rect = settingsWindowRect(VIEWPORT)
    expect(rect.width).toBe(SETTINGS_WINDOW_SPEC.maxWidth)
    expect(rect.height).toBe(Math.round(VIEWPORT.height * SETTINGS_WINDOW_SPEC.heightRatio))
  })

  it('caps the settings dialog on a narrow viewport, respecting the 48px margin', () => {
    // 810 would be 90% of 900, but the floating-window clamp keeps 48px clear on each side.
    const rect = settingsWindowRect({ width: 900, height: 700 })
    expect(rect.width).toBe(900 - VIEWPORT_MARGIN * 2)
    expect(rect.width).toBeLessThanOrEqual(Math.round(900 * SETTINGS_WINDOW_SPEC.widthRatio))
  })

  it('centres the auth dialog and caps its height', () => {
    const rect = authWindowRect(VIEWPORT)
    expect(rect.width).toBe(AUTH_WINDOW_SPEC.width)
    expect(rect.height).toBe(AUTH_WINDOW_SPEC.maxHeight)
    expect(rect.x).toBe(Math.round((VIEWPORT.width - rect.width) / 2))
  })

  it('centres the profile dialog without inheriting the settings window offset', () => {
    const rect = profileWindowRect(VIEWPORT)
    expect(rect.width).toBe(PROFILE_WINDOW_SPEC.width)
    expect(rect.height).toBe(PROFILE_WINDOW_SPEC.maxHeight)
    expect(rect.x).toBe(Math.round((VIEWPORT.width - rect.width) / 2))
    expect(rect.y).toBe(Math.round((VIEWPORT.height - rect.height) / 2))
  })

  it('keeps the profile dialog inside a short viewport', () => {
    const rect = profileWindowRect({ width: 900, height: 500 })
    expect(rect.height).toBeLessThanOrEqual(500 - 96)
    expect(rect.y).toBeGreaterThanOrEqual(0)
  })

  it('keeps the auth dialog inside a short viewport', () => {
    const rect = authWindowRect({ width: 1200, height: 500 })
    expect(rect.height).toBeLessThanOrEqual(500)
  })

  it('matches the Explore browser default size', () => {
    const rect = exploreWindowRect(VIEWPORT)
    expect(rect.width).toBe(900)
    expect(rect.height).toBe(Math.round(VIEWPORT.height * 0.8))
  })

  it('matches the IT Tools default size', () => {
    const rect = itToolsWindowRect(VIEWPORT)
    expect(rect.width).toBe(1152)
    expect(rect.height).toBe(Math.round(VIEWPORT.height * 0.78))
  })
})

describe('toggleFullscreen', () => {
  it('fills the viewport and remembers the previous rect', () => {
    const { rect, restored } = toggleFullscreen(BASE, VIEWPORT)
    expect(rect).toEqual({ x: 0, y: 0, width: VIEWPORT.width, height: VIEWPORT.height })
    expect(restored).toEqual(BASE)
  })
})
