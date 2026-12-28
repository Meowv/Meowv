import { defineStore } from 'pinia';
import { computed, ref } from 'vue';
import { WALLPAPER_APP } from '@/domain/systemApps';
import type { WindowOpenOptions, WindowViewSource } from '@/contracts/windows';
import {
  clampWindowRect,
  WINDOW_Z_BASE,
  toggleFullscreen as computeFullscreen,
  type WindowPlacement,
  type WindowRect,
  type Viewport,
} from '@/shared/windows/geometry';

/**
 * 浮动窗口管理器。
 *
 * 同一个 id 同时只有一个窗口；打开已打开的窗口只会使其获得焦点，不会重复堆叠。
 * 每个注册窗口提供自己的定位规则，store 保存其当前矩形。
 */

export interface WindowInstance extends WindowViewSource {
  pinned?: boolean;
  modal: boolean;
  stageKey?: string;
  stageManaged?: boolean;
  stageLocked?: boolean;
  parentId?: string;
  placement: WindowPlacement;
  rect: WindowRect;
  fullscreen: boolean;
  /** 贴边全屏：外框与内容铺满视口，仅避让系统安全区；Dock 临时自动隐藏。 */
  flush?: boolean;
  /** 退出全屏时恢复的几何。 */
  restored: WindowRect | null;
  /** 贴顶最大化前的浮窗位置，独立于全屏和双击缩放。 */
  maximizedFrom?: WindowRect;
  zoomRestored?: WindowRect;
  z: number;
}

export const useWindowsStore = defineStore('windows', () => {
  const instances = ref<WindowInstance[]>([]);
  const viewport = ref<Viewport>({ width: 1280, height: 800 });
  const stageMode = ref(false);
  const dockInset = ref(0);
  const menuBarInset = ref(0);
  const activeWindowId = ref<string | null>(null);
  let nextZ = WINDOW_Z_BASE + 1;

  function isModal(window: WindowInstance): boolean {
    return window.modal && !(stageMode.value && window.stageManaged);
  }

  const ordered = computed(() =>
    [...instances.value].sort((a, b) => Number(isModal(a)) - Number(isModal(b)) || a.z - b.z),
  );
  const visible = computed(() => ordered.value.filter((instance) => !instance.minimized));
  const activeModal = computed(() => {
    const topmost = visible.value.at(-1);
    return topmost && isModal(topmost) ? topmost : undefined;
  });

  function isOpen(id: string): boolean {
    return instances.value.some((instance) => instance.id === id);
  }

  function get(id: string): WindowInstance | null {
    return instances.value.find((instance) => instance.id === id) ?? null;
  }

  function workArea(bottom = 0): Viewport {
    const { width, height } = viewport.value;
    const top = Math.min(menuBarInset.value, height - 1);
    return { width, top, height: Math.max(1, height - top - bottom) };
  }

  function placementViewport(placement: WindowPlacement): Viewport {
    return workArea(placement.aboveDock ? dockInset.value : 0);
  }

  function movementViewport(placement: WindowPlacement): Viewport {
    if (placement.compact || viewport.value.width < 640) return placementViewport(placement);
    // 普通标题栏最高 56px，桌面应用为 48px。横向为控制按钮和拖动区留出空间。
    return { ...workArea(), keepVisibleHeight: 56, keepVisibleWidth: 200 };
  }

  function setDockInset(inset: number): void {
    dockInset.value = inset;
    for (const instance of instances.value) {
      if (instance.placement.aboveDock && !instance.fullscreen && !instance.maximizedFrom) {
        instance.rect = instance.placement.compact
          ? initialRect(instance.placement)
          : fitRect(instance.placement, instance.rect);
      }
    }
  }

  function setMenuBarInset(inset: number): void {
    if (menuBarInset.value === inset) return;
    menuBarInset.value = inset;
    fitWindows();
  }

  function fitRect(placement: WindowPlacement, rect: WindowRect): WindowRect {
    if (placement.compact) return rect;
    return clampWindowRect(rect, movementViewport(placement), placement.minimum);
  }

  function initialRect(placement: WindowPlacement): WindowRect {
    const { top = 0, width, height } = placementViewport(placement);
    const rect = placement.initialRect({ width, height });
    const initial = { ...rect, y: rect.y + top };
    return placement.compact
      ? initial
      : clampWindowRect(initial, { top, width, height }, placement.minimum);
  }

  function fullscreenViewport(instance: WindowInstance): Viewport {
    return instance.flush || instance.stageKey === WALLPAPER_APP.id ? viewport.value : workArea();
  }

  function maximizedRect(): WindowRect {
    const { width, height, top = 0 } = workArea();
    const gap = Math.min(8, Math.floor((width - 1) / 2), Math.floor((height - 1) / 2));
    const above = Math.floor(gap / 2);
    return { x: gap, y: top + above, width: width - gap * 2, height: height - above - gap };
  }

  function fitWindows(): void {
    for (const instance of instances.value) {
      if (instance.fullscreen)
        instance.rect = computeFullscreen(instance.rect, fullscreenViewport(instance)).rect;
      else if (instance.maximizedFrom) instance.rect = maximizedRect();
      else if (instance.placement.compact) instance.rect = initialRect(instance.placement);
      else instance.rect = fitRect(instance.placement, instance.rect);
    }
  }

  function setViewport(next: Viewport): void {
    viewport.value = next;
    fitWindows();
  }

  function setActiveWindow(id: string): void {
    const instance = get(id);
    if (instance && !instance.minimized) activeWindowId.value = id;
  }

  function activateDesktop(): void {
    activeWindowId.value = null;
  }

  function open(
    id: string,
    title: string,
    placement: WindowPlacement,
    payloadId?: string,
    options: WindowOpenOptions = {},
  ): void {
    const existing = get(id);
    if (existing) {
      existing.title = title;
      existing.payloadId = payloadId;
      existing.widgetSourceId = options.widgetSourceId;
      if (placement.pinned !== undefined) existing.pinned = placement.pinned;
      activate(id);
      return;
    }
    const initial = initialRect(placement);
    const instance: WindowInstance = {
      id,
      title,
      placement,
      payloadId,
      featureId: options.featureId,
      widgetSourceId: options.widgetSourceId,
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
    };
    const replaceIndex = instances.value.findIndex((entry) => entry.id === options.replaceId);
    if (replaceIndex === -1) instances.value.push(instance);
    else instances.value.splice(replaceIndex, 1, instance);
    setActiveWindow(id);
  }

  function close(id: string): void {
    instances.value = instances.value.filter((instance) => instance.id !== id);
  }

  function closeAll(keepId?: string): void {
    const kept = keepId ? get(keepId) : null;
    instances.value = kept ? [kept] : [];
    activeWindowId.value = kept && !kept.minimized ? kept.id : null;
  }

  function activate(id: string): void {
    const instance = get(id);
    if (!instance) return;
    instance.minimized = false;
    instance.z = nextZ++;
    setActiveWindow(id);
  }

  function minimize(id: string): void {
    const instance = get(id);
    if (!instance || isModal(instance)) return;
    instance.minimized = true;
  }

  function setMaximized(id: string, origin?: WindowRect): void {
    const instance = get(id);
    if (!instance || instance.minimized || instance.fullscreen || instance.placement.compact)
      return;
    if (origin) {
      instance.maximizedFrom = origin;
      instance.rect = maximizedRect();
    } else if (instance.maximizedFrom) {
      instance.rect = fitRect(instance.placement, instance.maximizedFrom);
      instance.maximizedFrom = undefined;
    }
  }

  function setRect(id: string, rect: WindowRect): void {
    const instance = get(id);
    if (!instance || instance.minimized || instance.fullscreen || instance.maximizedFrom) return;
    instance.rect = fitRect(instance.placement, rect);
  }

  function setFullscreen(id: string, fullscreen: boolean): void {
    const instance = get(id);
    if (!instance || instance.minimized) return;
    if (fullscreen === instance.fullscreen) return;

    if (fullscreen) {
      if (instance.maximizedFrom) setMaximized(id);
      const { rect, restored } = computeFullscreen(instance.rect, fullscreenViewport(instance));
      instance.restored = restored;
      instance.rect = rect;
      instance.fullscreen = true;
      instance.flush = false;
    } else if (instance.restored) {
      instance.rect = fitRect(instance.placement, instance.restored);
      instance.restored = null;
      instance.fullscreen = false;
      instance.flush = false;
    }
  }

  function setFlushFullscreen(id: string, flush: boolean): void {
    const instance = get(id);
    if (!instance || instance.minimized || !instance.fullscreen) return;
    instance.flush = flush;
    instance.rect = computeFullscreen(instance.rect, fullscreenViewport(instance)).rect;
  }

  function toggleZoom(id: string): void {
    const instance = get(id);
    if (!instance || instance.placement.compact) return;
    if (instance.fullscreen) setFullscreen(id, false);
    if (instance.maximizedFrom) return setMaximized(id);
    const previous = instance.zoomRestored;
    instance.zoomRestored = previous ? undefined : instance.rect;
    setRect(id, previous ?? initialRect(instance.placement));
  }

  function setTitle(id: string, title: string): void {
    const instance = get(id);
    if (instance) instance.title = title;
  }

  return {
    instances,
    ordered,
    visible,
    activeModal,
    viewport,
    stageMode,
    activeWindowId,
    setActiveWindow,
    activateDesktop,
    isModal,
    isOpen,
    get,
    setViewport,
    placementViewport,
    movementViewport,
    setDockInset,
    setMenuBarInset,
    open,
    close,
    closeAll,
    activate,
    minimize,
    setRect,
    setMaximized,
    setFullscreen,
    setFlushFullscreen,
    toggleZoom,
    setTitle,
  };
});
