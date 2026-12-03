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
 * 浮动窗口管理器。
 *
 * 同一个 id 同时只有一个窗口；打开已打开的窗口只会使其获得焦点，不会重复堆叠。
 * 每个注册窗口提供自己的定位规则，store 保存其当前矩形。
 */

interface WindowInstance {
  id: string
  placement: WindowPlacement
  title: string
  rect: WindowRect
  fullscreen: boolean
  /** 退出全屏时恢复的几何。 */
  restored: WindowRect | null
  z: number
  /** 可选载荷，如正在配置的组件。 */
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
