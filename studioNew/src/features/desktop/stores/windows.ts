import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import {
  clampWindowRect,
  WINDOW_Z_BASE,
  toggleFullscreen as computeFullscreen,
  type WindowPlacement,
  type WindowRect,
  type Viewport,
} from '@/shared/windows/geometry'

/**
 * Floating window manager.
 *
 * One window at a time per id; opening an already-open window focuses it instead of stacking a
 * duplicate. Each registered window supplies its placement rule, and the store keeps its active rect.
 */

export interface WindowInstance {
  id: string
  placement: WindowPlacement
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

  function isOpen(id: string): boolean {
    return instances.value.some((instance) => instance.id === id)
  }

  function get(id: string): WindowInstance | null {
    return instances.value.find((instance) => instance.id === id) ?? null
  }

  function fitRect(placement: WindowPlacement, rect: WindowRect): WindowRect {
    if (placement.compact) return rect
    return clampWindowRect(rect, viewport.value)
  }

  function setViewport(next: Viewport): void {
    viewport.value = next
    for (const instance of instances.value) {
      if (instance.fullscreen) instance.rect = computeFullscreen(instance.rect, next).rect
      else if (instance.placement.compact) instance.rect = instance.placement.initialRect(next)
      else instance.rect = fitRect(instance.placement, instance.rect)
    }
  }

  function open(id: string, title: string, placement: WindowPlacement, payloadId?: string): void {
    const existing = get(id)
    if (existing) {
      existing.title = title
      existing.payloadId = payloadId
      focus(id)
      return
    }
    instances.value = [
      ...instances.value,
      { id, title, placement, rect: fitRect(placement, placement.initialRect(viewport.value)), fullscreen: false, restored: null, z: nextZ++, ...(payloadId ? { payloadId } : {}) },
    ]
  }

  function close(id: string): void {
    instances.value = instances.value.filter((instance) => instance.id !== id)
  }

  function closeAll(): void {
    instances.value = []
  }

  function focus(id: string): void {
    const instance = get(id)
    if (!instance) return
    instance.z = nextZ++
  }

  function setRect(id: string, rect: WindowRect): void {
    const instance = get(id)
    if (!instance || instance.fullscreen) return
    instance.rect = fitRect(instance.placement, rect)
  }

  function setFullscreen(id: string, fullscreen: boolean): void {
    const instance = get(id)
    if (!instance) return
    if (fullscreen === instance.fullscreen) return

    if (fullscreen) {
      const { rect, restored } = computeFullscreen(instance.rect, viewport.value)
      instance.restored = restored
      instance.rect = rect
      instance.fullscreen = true
    } else if (instance.restored) {
      instance.rect = fitRect(instance.placement, instance.restored)
      instance.restored = null
      instance.fullscreen = false
    }
  }

  function setTitle(id: string, title: string): void {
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
