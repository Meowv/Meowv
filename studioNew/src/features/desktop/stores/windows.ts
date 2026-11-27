import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import {
  authWindowRect,
  clampWindowRect,
  profileWindowRect,
  WINDOW_Z_BASE,
  toggleFullscreen as computeFullscreen,
  type WindowRect,
  type Viewport,
} from '../engine/windowGeometry'

/**
 * Floating window manager.
 *
 * One window at a time per id; opening an already-open window focuses it instead of stacking a
 * duplicate. Geometry is owned here so a window keeps its position across close/open within a session
 * (matching the original), while the *rules* stay in `engine/windowGeometry`.
 */

export type WindowId = 'settings' | 'it-tools' | 'widget-config' | 'widget-detail' | 'auth' | 'profile' | 'explore'

export interface WindowInstance {
  id: WindowId
  title: string
  rect: WindowRect
  fullscreen: boolean
  /** Geometry to restore when leaving fullscreen. */
  restored: WindowRect | null
  z: number
  /** Optional payload, e.g. the widget being configured. */
  payloadId?: string
}

export const useWindowsStore = defineStore('windows', () => {
  const instances = ref<WindowInstance[]>([])
  const viewport = ref<Viewport>({ width: 1280, height: 800 })
  let nextZ = WINDOW_Z_BASE + 1

  const visible = computed(() => [...instances.value].sort((a, b) => a.z - b.z))

  function isOpen(id: WindowId): boolean {
    return instances.value.some((instance) => instance.id === id)
  }

  function get(id: WindowId): WindowInstance | null {
    return instances.value.find((instance) => instance.id === id) ?? null
  }

  function fitRect(id: WindowId, rect: WindowRect): WindowRect {
    if (id === 'auth' || id === 'profile') return rect
    return clampWindowRect(rect, viewport.value)
  }

  function setViewport(next: Viewport): void {
    viewport.value = next
    for (const instance of instances.value) {
      if (instance.fullscreen) instance.rect = computeFullscreen(instance.rect, next).rect
      else if (instance.id === 'auth') instance.rect = authWindowRect(next)
      else if (instance.id === 'profile') instance.rect = profileWindowRect(next)
      else instance.rect = fitRect(instance.id, instance.rect)
    }
  }

  function open(id: WindowId, title: string, rect: WindowRect, payloadId?: string): void {
    const existing = get(id)
    if (existing) {
      existing.title = title
      if (payloadId !== undefined) existing.payloadId = payloadId
      focus(id)
      return
    }
    instances.value = [
      ...instances.value,
      { id, title, rect: fitRect(id, rect), fullscreen: false, restored: null, z: nextZ++, ...(payloadId ? { payloadId } : {}) },
    ]
  }

  function close(id: WindowId): void {
    instances.value = instances.value.filter((instance) => instance.id !== id)
  }

  function closeAll(): void {
    instances.value = []
  }

  function focus(id: WindowId): void {
    const instance = get(id)
    if (!instance) return
    instance.z = nextZ++
  }

  function setRect(id: WindowId, rect: WindowRect): void {
    const instance = get(id)
    if (!instance || instance.fullscreen) return
    instance.rect = fitRect(id, rect)
  }

  function setFullscreen(id: WindowId, fullscreen: boolean): void {
    const instance = get(id)
    if (!instance) return
    if (fullscreen === instance.fullscreen) return

    if (fullscreen) {
      const { rect, restored } = computeFullscreen(instance.rect, viewport.value)
      instance.restored = restored
      instance.rect = rect
      instance.fullscreen = true
    } else if (instance.restored) {
      instance.rect = fitRect(id, instance.restored)
      instance.restored = null
      instance.fullscreen = false
    }
  }

  function setTitle(id: WindowId, title: string): void {
    const instance = get(id)
    if (instance) instance.title = title
  }

  return {
    instances,
    visible,
    viewport,
    isOpen,
    get,
    setViewport,
    open,
    close,
    closeAll,
    focus,
    setRect,
    setFullscreen,
    setTitle,
  }
})
