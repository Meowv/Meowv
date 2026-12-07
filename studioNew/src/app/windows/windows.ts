import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import type { WindowOpenOptions, WindowViewSource } from '@/contracts/windows'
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

export interface WindowInstance extends WindowViewSource {
  pinned?: boolean
  modal: boolean
  stageKey?: string
  stageManaged?: boolean
  stageLocked?: boolean
  parentId?: string
  placement: WindowPlacement
  title: string
  rect: WindowRect
  fullscreen: boolean
  /** 真全屏：覆盖桌面顶部与 Dock 安全区。 */
  flush?: boolean
  /** 退出全屏时恢复的几何。 */
  restored: WindowRect | null
  zoomRestored?: WindowRect
  z: number
}

export const useWindowsStore = defineStore('windows', () => {
  const instances = ref<WindowInstance[]>([])
  const viewport = ref<Viewport>({ width: 1280, height: 800 })
  const stageMode = ref(false)
  const dockInset = ref(0)
  let nextZ = WINDOW_Z_BASE + 1

  function isModal(window: WindowInstance): boolean {
    return window.modal && !(stageMode.value && window.stageManaged)
  }

  const ordered = computed(() => [...instances.value].sort(
    (a, b) => Number(isModal(a)) - Number(isModal(b)) || a.z - b.z,
  ))
  const visible = computed(() => ordered.value.filter((instance) => !instance.minimized))
  const activeModal = computed(() => {
    const topmost = visible.value.at(-1)
    return topmost && isModal(topmost) ? topmost : undefined
  })

  function isOpen(id: string): boolean {
    return instances.value.some((instance) => instance.id === id)
  }

  function get(id: string): WindowInstance | null {
    return instances.value.find((instance) => instance.id === id) ?? null
  }

  function placementViewport(placement: WindowPlacement): Viewport {
    const area = viewport.value
    return placement.aboveDock
      ? { width: area.width, height: Math.max(1, area.height - dockInset.value) }
      : area
  }

  function setDockInset(inset: number): void {
    dockInset.value = inset
    for (const instance of instances.value) {
      if (instance.placement.aboveDock && !instance.fullscreen) {
        instance.rect = fitRect(instance.placement, instance.rect)
      }
    }
  }

  function fitRect(placement: WindowPlacement, rect: WindowRect): WindowRect {
    if (placement.compact) return rect
    return clampWindowRect(rect, placementViewport(placement), placement.minimum)
  }

  function setViewport(next: Viewport): void {
    viewport.value = next
    for (const instance of instances.value) {
      if (instance.fullscreen) instance.rect = computeFullscreen(instance.rect, next).rect
      else if (instance.placement.compact) instance.rect = instance.placement.initialRect(next)
      else instance.rect = fitRect(instance.placement, instance.rect)
    }
  }

  function open(
    id: string, title: string, placement: WindowPlacement, payloadId?: string,
    options: WindowOpenOptions = {},
  ): void {
    const existing = get(id)
    if (existing) {
      existing.title = title
      existing.payloadId = payloadId
      if (placement.pinned !== undefined) existing.pinned = placement.pinned
      activate(id)
      return
    }
    const initial = fitRect(placement, placement.initialRect(placementViewport(placement)))
    const instance: WindowInstance = {
      id, title, placement, payloadId, featureId: options.featureId,
      modal: options.modal ?? true,
      stageKey: options.stageKey ?? payloadId,
      stageManaged: options.stageManaged,
      stageLocked: options.stageLocked,
      parentId: options.parentId,
      pinned: placement.pinned,
      minimized: false,
      rect: initial,
      fullscreen: false,
      flush: false,
      restored: null,
      z: nextZ++,
    }
    const replaceIndex = instances.value.findIndex((entry) => entry.id === options.replaceId)
    if (replaceIndex === -1) instances.value.push(instance)
    else instances.value.splice(replaceIndex, 1, instance)
  }

  function close(id: string): void {
    instances.value = instances.value.filter((instance) => instance.id !== id)
  }

  function closeAll(keepId?: string): void {
    const kept = keepId ? get(keepId) : null
    instances.value = kept ? [kept] : []
  }

  function activate(id: string): void {
    const instance = get(id)
    if (!instance) return
    instance.minimized = false
    instance.z = nextZ++
  }

  function minimize(id: string): void {
    const instance = get(id)
    if (!instance || isModal(instance)) return
    instance.minimized = true
  }

  function setRect(id: string, rect: WindowRect): void {
    const instance = get(id)
    if (!instance || instance.minimized || instance.fullscreen) return
    instance.rect = fitRect(instance.placement, rect)
  }

  function setFullscreen(id: string, fullscreen: boolean): void {
    const instance = get(id)
    if (!instance || instance.minimized) return
    if (fullscreen === instance.fullscreen) return

    if (fullscreen) {
      const { rect, restored } = computeFullscreen(instance.rect, viewport.value)
      instance.restored = restored
      instance.rect = rect
      instance.fullscreen = true
      instance.flush = false
    } else if (instance.restored) {
      instance.rect = fitRect(instance.placement, instance.restored)
      instance.restored = null
      instance.fullscreen = false
      instance.flush = false
    }
  }

  function setFlushFullscreen(id: string, flush: boolean): void {
    const instance = get(id)
    if (!instance || instance.minimized || !instance.fullscreen) return
    instance.flush = flush
  }

  function toggleZoom(id: string): void {
    const instance = get(id)
    if (!instance || instance.placement.compact) return
    if (instance.fullscreen) setFullscreen(id, false)
    const previous = instance.zoomRestored
    instance.zoomRestored = previous ? undefined : instance.rect
    setRect(id, previous ?? instance.placement.initialRect(placementViewport(instance.placement)))
  }

  function setTitle(id: string, title: string): void {
    const instance = get(id)
    if (instance) instance.title = title
  }

  return {
    instances,
    ordered,
    visible,
    activeModal,
    viewport,
    stageMode,
    isModal,
    isOpen,
    get,
    setViewport,
    placementViewport,
    setDockInset,
    open,
    close,
    closeAll,
    activate,
    minimize,
    setRect,
    setFullscreen,
    setFlushFullscreen,
    toggleZoom,
    setTitle,
  }
})
