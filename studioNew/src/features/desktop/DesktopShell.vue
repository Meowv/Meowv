<script setup lang="ts">
import { computed, inject, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import './styles/desktop.css'
import type { DesktopItem, DesktopLayout } from '@/types/desktop'
import { DESKTOP_LIMITS } from '@/types/desktop'
import { useDesktopStore } from './stores/desktop'
import { createDefaultConfig } from './registry/widgetRegistry'
import { useSettingsStore } from './stores/settings'
import { useAuthStore, useAvatarBlobUrl } from '@/features/account'
import { getFaviconBaseUrl } from '@/features/providers'
import { getDesktopGridMetrics, getGridColumns, withVirtualTrailingPage } from './engine/gridMetrics'
import { locateItem, reorderLayout } from './engine/layoutEngine'
import { useDesktopDrag, type KeyboardDirection } from './composables/useDesktopDrag'
import type { DragSubject } from './engine/dragEngine'
import { useIdleTimer } from './composables/useIdleTimer'
import DesktopIcon from './desktop/DesktopIcon.vue'
import DesktopWidgetTile from './desktop/DesktopWidgetTile.vue'
import DesktopSearch from './desktop/DesktopSearch.vue'
import DesktopContextMenu from './desktop/DesktopContextMenu.vue'
import type { MenuEntry } from './desktop/menuTypes'
import DesktopItemDialog from './desktop/DesktopItemDialog.vue'
import DesktopFolderModal from './desktop/DesktopFolderModal.vue'
import LockScreen from './desktop/LockScreen.vue'
import DockBar from './dock/DockBar.vue'
import WidgetRenderer from './widgets/WidgetRenderer.vue'
import WidgetGallery from './widgets/WidgetGallery.vue'
import WindowHost from './windows/WindowHost.vue'
import { useWindowsStore } from './stores/windows'
import { BOOT_RESULT_KEY } from '@/app/keys'
import { useWallpaperUrl } from '@/features/providers/useWallpaperUrl'
import { DEFAULT_WALLPAPER } from './data/defaultLayout'

/**
 * Desktop shell.
 *
 * Composition only: this component owns layout of the visible surface and translates store
 * mutations into the engine calls it needs. Layout maths, collision, drag transactions and FLIP
 * live in `engine/`, and all persistence lives in `stores/desktop`.
 *
 * Interaction thresholds come from the original (see `docs/baseline/behavior.md` §3):
 * mouse 8px activation, touch 500ms/10px, collision debounce 60/300ms, folder merge 500ms,
 * page swipe 10px direction lock with 20% distance / 0.3px·ms⁻¹ velocity thresholds.
 */

const store = useDesktopStore()
const settings = useSettingsStore()
const windows = useWindowsStore()
const auth = useAuthStore()
// The avatar endpoint requires Bearer auth; <img src> cannot send it, so fetch through the
// account composable and render its blob URL instead.
const { blobUrl: avatarSrc } = useAvatarBlobUrl()
const windowHost = ref<InstanceType<typeof WindowHost> | null>(null)

const t = (key: string, params?: Record<string, string | number>) => settings.t(key, params)

// ---------------------------------------------------------------------------
// Viewport
// ---------------------------------------------------------------------------

const rootRef = ref<HTMLElement | null>(null)
const viewport = ref({ width: 1280, height: 800 })

const metrics = computed(() => getDesktopGridMetrics(viewport.value.width, viewport.value.height))
const columns = computed(() => getGridColumns(viewport.value.width))

const gridStyle = computed(() => ({
  gridTemplateColumns: `repeat(${columns.value}, ${metrics.value.cellSize}px)`,
  gridAutoRows: `${metrics.value.cellSize}px`,
  gap: `${metrics.value.gap}px`,
  // `max-content` keeps the fixed-pixel tracks from being squeezed; the parent centres the grid.
  width: 'max-content',
  maxWidth: '100%',
  justifyContent: 'center',
}))

function measureViewport(): void {
  viewport.value = { width: window.innerWidth, height: window.innerHeight }
}

// ---------------------------------------------------------------------------
// Wallpaper
// ---------------------------------------------------------------------------

const boot = inject(BOOT_RESULT_KEY)
const { url: wallpaperUrl } = useWallpaperUrl(
  () => settings.displayBackgroundImage,
  () => boot?.scopeStorage.value ?? null,
  DEFAULT_WALLPAPER,
)

// The provider layer decides whether a legacy favicon proxy is configured. An empty base makes
// `resolveIcon` fall back to a letter icon without firing a request to a failing path.
const faviconBaseUrl = computed(() => getFaviconBaseUrl())

// ---------------------------------------------------------------------------
// Menus, dialogs, folder, lock
// ---------------------------------------------------------------------------

interface ContextState {
  x: number
  y: number
  item?: DesktopItem
  inDock?: boolean
}

const context = ref<ContextState | null>(null)
const openedFolderId = ref<string | null>(null)
const openedFolder = computed(() => store.flatItems.find((item) => item.id === openedFolderId.value && item.type === 'folder'))

type DialogState =
  | { mode: 'add-link'; pageIndex: number }
  | { mode: 'add-folder'; pageIndex: number }
  | { mode: 'edit'; item: DesktopItem }
  | null

const dialog = ref<DialogState>(null)
const duplicateItem = ref<DesktopItem | null>(null)
const galleryOpen = ref(false)
const galleryPage = ref(0)

function onWidgetAdded(payload: { type: DesktopItem['widgetType']; size: NonNullable<DesktopItem['widgetSize']> }): void {
  if (!payload.type) return
  store.saveSnapshot()
  store.addWidget(payload.type, payload.size, createDefaultConfig(payload.type) as never, galleryPage.value)
  galleryOpen.value = false
}
const toast = ref<string | null>(null)
let toastTimer: ReturnType<typeof setTimeout> | null = null

function showToast(message: string): void {
  toast.value = message
  if (toastTimer !== null) clearTimeout(toastTimer)
  toastTimer = setTimeout(() => {
    toast.value = null
  }, 3200)
}

// A failed layout write has already been rolled back by the store; make it visible.
const stopPersistFailure = store.onPersistFailure(() => showToast(t('desktop.saveFailed')))

const locked = ref(false)

useIdleTimer(
  () => {
    locked.value = true
  },
  {
    // `0` means "never lock", which the timer expresses as a disabled timer.
    enabled: computed(() => !locked.value && settings.lockIdleTimeout > 0),
    timeoutMs: computed(() => settings.lockIdleTimeout * 1000),
  },
)

// ---------------------------------------------------------------------------
// Drag
// ---------------------------------------------------------------------------

const previewLayout = shallowRef<DesktopLayout | null>(null)
const displayedPages = computed(() => withVirtualTrailingPage((previewLayout.value ?? store.layout).pages))
let previewTarget: string | null = null
let previewGeneration = 0

function showPreview(next: DesktopLayout | null): void {
  if (previewLayout.value === next) return
  const generation = ++previewGeneration
  drag.snapshotForFlip(drag.draggingId.value ?? '')
  previewLayout.value = next
  void nextTick(() => {
    requestAnimationFrame(() => {
      if (generation === previewGeneration) drag.playFlip()
    })
  })
}

const drag = useDesktopDrag({
  root: rootRef,
  lookupType: (id) => store.flatItems.find((item) => item.id === id)?.type ?? null,
  lookupItem: (id) => store.flatItems.find((item) => item.id === id) ?? null,
  onPreview: (subject, targetId) => {
    if (previewTarget === targetId) return
    previewTarget = targetId
    const source = locateItem(store.layout, subject.id)
    const target = targetId ? locateItem(store.layout, targetId) : null
    if (!target || !source || source.container !== 'page' || target.container !== 'page'
      || source.pageIndex !== target.pageIndex || source.parentFolderId || target.parentFolderId) {
      showPreview(null)
      return
    }
    const layout = reorderLayout(store.layout, subject.id, targetId!)
    showPreview(layout === store.layout ? null : layout)
  },
  onFinish: () => {
    previewTarget = null
    showPreview(null)
  },
  pageIndex: () => store.currentPage,
  totalPages: () => store.totalPages,
  onCommit: (subject, target) => {
    const previous = store.layout
    const folder = openedFolder.value

    switch (target.kind) {
      case 'reorder':
        if (subject.container === 'folder' && folder) {
          store.reorderInsideFolder(folder.id, subject.id, target.targetId)
        } else {
          store.reorder(subject.id, target.targetId)
        }
        break
      case 'into-folder':
        store.moveToFolder(subject.id, target.targetId)
        break
      case 'merge-folder':
        store.mergeToNewFolder(subject.id, target.targetId)
        break
      case 'to-dock':
        if (!store.moveToDock(subject.id)) showToast(t('desktop.dockFull', { max: DESKTOP_LIMITS.maxDockItems }))
        break
      case 'to-page': {
        if (subject.container === 'page' && target.pageIndex === store.currentPage) break
        store.moveToPage(subject.id, target.pageIndex)
        const destination = store.layout.pages.findIndex(page => page.some(item => item.id === subject.id))
        if (destination >= 0 && store.layout !== previous) goToPage(destination)
        break
      }
      case 'folder-out':
        if (folder) store.moveOutOfFolder(subject.id, folder.id, store.currentPage)
        break
    }

    if (store.layout === previous) return
    store.saveSnapshot(previous)
    void nextTick(() => {
      requestAnimationFrame(() => drag.playFlip())
    })
  },
})

function onItemPointerDown(event: PointerEvent, item: DesktopItem, container: DragSubject['container']): void {
  if (drag.isKeyboardDragging.value) return
  drag.onPointerDown(event, item, container)
}

// Keyboard drag: Space picks up the focused tile, arrows choose a slot, Enter drops, Esc cancels.
const KEYBOARD_DIRECTIONS: Record<string, KeyboardDirection> = {
  ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right',
}
let keyboardDragId: string | null = null
const keyboardTargetTitle = computed(
  () => store.flatItems.find((item) => item.id === drag.targetId.value)?.title ?? '',
)

function focusDesktopItem(id: string): void {
  void nextTick(() => {
    rootRef.value?.querySelector<HTMLElement>(`[data-item-id="${CSS.escape(id)}"]`)?.focus({ preventScroll: true })
  })
}

function onGlobalKeydown(event: KeyboardEvent): void {
  if (event.isComposing || event.defaultPrevented || locked.value || dialog.value || galleryOpen.value ||
    openedFolderId.value || windows.visible.length > 0) return

  if (drag.isKeyboardDragging.value) {
    const direction = KEYBOARD_DIRECTIONS[event.key]
    if (direction) {
      event.preventDefault()
      drag.moveKeyboardTarget(direction)
      return
    }
    if (event.key === 'Escape') {
      event.preventDefault()
      const id = keyboardDragId
      drag.cancelKeyboardDrag()
      if (id) focusDesktopItem(id)
      return
    }
    if (event.key === 'Enter') {
      event.preventDefault()
      const id = keyboardDragId
      drag.commitKeyboardDrag(!event.shiftKey)
      if (id) focusDesktopItem(id)
    }
    return
  }

  if (event.key !== ' ' || event.repeat) return
  const active = document.activeElement
  if (!(active instanceof HTMLElement)) return
  const tile = active.closest<HTMLElement>('[data-item-id]')
  if (!tile || !rootRef.value?.contains(tile)) return
  const item = store.flatItems.find((entry) => entry.id === tile.dataset.itemId)
  if (!item) return

  event.preventDefault()
  keyboardDragId = item.id
  const container = tile.closest('[data-dock]') ? 'dock' : tile.closest('[data-folder-panel]') ? 'folder' : 'page'
  drag.startKeyboardDrag(item, container)
}

// ---------------------------------------------------------------------------
// Activation
// ---------------------------------------------------------------------------

function openExternal(url: string): void {
  if (settings.linkOpenMode === 'same-tab') {
    window.location.href = url
    return
  }
  window.open(url, '_blank', 'noopener,noreferrer')
}

/** Clicking a widget opens its settings; the drag tail is suppressed first. */
function openWidget(item: DesktopItem): void {
  if (item.widgetType === 'itTools') {
    windowHost.value?.openFeatureWindow('it-tools')
    return
  }
  windowHost.value?.openWidgetDetail(item)
}

function activateWidget(item: DesktopItem): void {
  if (drag.consumeClickSuppression()) return
  store.select(item.id)
  openWidget(item)
}

function activate(item: DesktopItem): void {
  if (drag.consumeClickSuppression()) return
  store.select(item.id)

  if (item.type === 'folder') {
    openedFolderId.value = item.id
    return
  }

  if (item.type === 'widget') {
    openWidget(item)
    return
  }

  if (item.type === 'app') {
    if (item.id.startsWith('app-') && windowHost.value?.openFeatureWindow(item.id.slice(4))) return
    showToast(`${item.title}: ${t('desktop.appPending')}`)
    return
  }

  if (item.url) openExternal(item.url)
}

// ---------------------------------------------------------------------------
// Context menus
// ---------------------------------------------------------------------------

const ITEM_MENU = computed<MenuEntry[]>(() => {
  const state = context.value
  if (!state?.item) return []

  const item = state.item
  const inDock = state.inDock === true
  const entries: MenuEntry[] = []

  if (item.type !== 'app') {
    entries.push({
      id: 'edit',
      label: t('desktop.editItem'),
      icon: ['M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z'],
    })
  }

  // "Move to page" is only meaningful with more than one page.
  if (store.totalPages > 1 && item.type !== 'app') {
    const itemPageIndex = store.layout.pages.findIndex((page) => page.some((entry) => entry.id === item.id))
    store.visiblePages.forEach((_page, index) => {
      entries.push({
        id: `page:${index}`,
        label: t('desktop.moveToPageNumber', { page: index + 1 }),
        divider: index === 0,
        groupLabel: index === 0 ? t('desktop.moveToPage') : undefined,
        disabled: index === (inDock ? store.currentPage : itemPageIndex),
        icon: ['M3 4h18v16H3z', 'M8 4v16'],
      })
    })
  }

  if (item.type !== 'widget') {
    entries.push(inDock
      ? {
          id: 'from-dock',
          label: t('desktop.removeFromDock'),
          icon: ['M12 19V5', 'm5 12 7-7 7 7'],
        }
      : {
          id: 'to-dock',
          label: t('desktop.moveToDock'),
          disabled: store.isDockFull,
          icon: ['M12 5v14', 'm19 12-7 7-7-7'],
          ...(store.isDockFull ? { hint: `${DESKTOP_LIMITS.maxDockItems}/${DESKTOP_LIMITS.maxDockItems}` } : {}),
        })
  }

  if (item.type !== 'app') {
    entries.push({
      id: 'delete',
      label: item.type === 'folder' ? t('desktop.deleteFolder') : t('desktop.deleteItem'),
      danger: true,
      divider: true,
      icon: ['M3 6h18', 'M19 6v14H5V6', 'M8 6V3h8v3'],
    })
  }

  return entries
})

const blankMenu = ref<{ x: number; y: number; pageIndex: number } | null>(null)

const BLANK_MENU = computed<MenuEntry[]>(() => {
  const entries: MenuEntry[] = [
    { id: 'add-link', label: t('desktop.addLink'), icon: ['M12 5v14', 'M5 12h14'] },
    { id: 'add-folder', label: t('desktop.addFolder'), icon: ['M3 6h7l2 3h9v11H3z'] },
    { id: 'add-widget', label: t('desktop.addWidget'), icon: ['M3 3h7v7H3z', 'M14 3h7v7h-7z', 'M3 14h7v7H3z', 'M14 14h7v7h-7z'] },
    { id: 'explore', label: t('explore.title'), divider: true, icon: ['M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20', 'M2 12h20', 'M12 2c3 3 3 17 0 20'] },
    { id: 'settings', label: t('desktop.wallpaperSettings'), icon: ['M2 2h20v20H2z', 'M2 10h20', 'M10 2v8'] },
  ]

  if (store.canRollback) {
    entries.push({ id: 'undo', label: t('desktop.undo'), divider: true, icon: ['M9 7 4 12l5 5', 'M4 12h9a7 7 0 1 1-2 5'] })
  }

  return entries
})

function onItemContext(payload: { item: DesktopItem; x: number; y: number }, inDock = false): void {
  if (drag.isDragging.value || dialog.value || galleryOpen.value || windows.visible.length > 0) return
  blankMenu.value = null
  context.value = { ...payload, inDock }
}

function onBlankContext(event: MouseEvent, pageIndex: number): void {
  // Only the blank page surface opens this menu; a right-click on a tile is handled by the tile.
  if (
    drag.isDragging.value ||
    dialog.value ||
    galleryOpen.value ||
    windows.visible.length > 0 ||
    (event.target as HTMLElement).closest('[data-item-id]')
  ) return
  context.value = null
  store.select(null)
  blankMenu.value = { x: event.clientX, y: event.clientY, pageIndex }
}

/** Dock "+" reports a click position rather than a mouse event. */
function openAuthWindow(): void {
  windowHost.value?.openFeatureWindow('auth')
}

function openProfileWindow(): void {
  windowHost.value?.openFeatureWindow('profile')
}

function openAddMenu(payload: { x: number; y: number }): void {
  context.value = null
  blankMenu.value = { x: payload.x, y: payload.y, pageIndex: store.currentPage }
}

function handleItemMenu(id: string): void {
  const state = context.value
  context.value = null
  if (!state?.item) return

  const item = state.item

  if (id === 'edit') {
    if (item.type === 'widget') {
      windowHost.value?.openWidgetConfig(item)
      return
    }
    dialog.value = { mode: 'edit', item }
    return
  }
  if (id === 'to-dock') {
    if (!store.moveToDock(item.id)) showToast(t('desktop.dockFull', { max: DESKTOP_LIMITS.maxDockItems }))
    return
  }
  if (id === 'from-dock') {
    store.moveFromDock(item.id, store.currentPage)
    return
  }
  if (id.startsWith('page:')) {
    const pageIndex = Number.parseInt(id.slice(5), 10)
    if (Number.isFinite(pageIndex)) store.moveToPage(item.id, pageIndex)
    return
  }
  if (id === 'delete') {
    store.saveSnapshot()
    store.removeItem(item.id)
    if (openedFolderId.value === item.id) openedFolderId.value = null
  }
}

function handleBlankMenu(id: string): void {
  const state = blankMenu.value
  blankMenu.value = null
  if (!state) return

  if (id === 'add-link') {
    duplicateItem.value = null
    dialog.value = { mode: 'add-link', pageIndex: state.pageIndex }
    return
  }
  if (id === 'add-folder') {
    dialog.value = { mode: 'add-folder', pageIndex: state.pageIndex }
    return
  }
  if (id === 'add-widget') {
    galleryPage.value = state.pageIndex
    galleryOpen.value = true
    return
  }
  if (id === 'undo') {
    store.rollback()
    return
  }
  if (id === 'explore' || id === 'settings') {
    windowHost.value?.openFeatureWindow(id)
  }
}

// ---------------------------------------------------------------------------
// Dialog submit
// ---------------------------------------------------------------------------

function submitDialog(value: { title: string; url?: string }): void {
  const state = dialog.value
  if (!state) return

  if (state.mode === 'edit') {
    store.saveSnapshot()
    store.updateItem(state.item.id, value.url === undefined ? { title: value.title } : { title: value.title, url: value.url })
    dialog.value = null
    return
  }

  store.saveSnapshot()

  if (state.mode === 'add-folder') {
    const folder: DesktopItem = {
      id:
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? `folder-${crypto.randomUUID()}`
          : `folder-${Date.now()}`,
      type: 'folder',
      title: value.title,
      children: [],
    }
    store.addItem(folder, state.pageIndex)
    dialog.value = null
    return
  }

  if (!value.url) return

  const item: DesktopItem = {
    id:
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? `link-${crypto.randomUUID()}`
        : `link-${Date.now()}`,
    type: 'link',
    title: value.title,
    url: value.url,
    icon: '',
  }

  const duplicate = store.addItem(item, state.pageIndex)
  if (duplicate) {
    duplicateItem.value = duplicate
    return
  }

  duplicateItem.value = null
  dialog.value = null
}

// ---------------------------------------------------------------------------
// Paging: track offset, swipe, dots
// ---------------------------------------------------------------------------

const trackOffset = ref(0)
const trackAnimated = ref(true)

const pageWidth = computed(() => viewport.value.width)

const trackStyle = computed(() => ({
  width: `${pageWidth.value * store.visiblePages.length}px`,
  transform: `translate3d(${trackOffset.value}px, 0, 0)`,
  transition: trackAnimated.value ? 'transform 0.4s cubic-bezier(0.25, 1, 0.5, 1)' : 'none',
}))

const pageStyle = computed(() => ({ width: `${pageWidth.value}px` }))

function applyPageOffset(animated = true): void {
  trackAnimated.value = animated
  trackOffset.value = -store.currentPage * pageWidth.value
}

function goToPage(index: number): void {
  store.setCurrentPage(index)
  applyPageOffset(true)
}

// Swipe state
const SWIPE_DIRECTION_LOCK_PX = 10
const SWIPE_DISTANCE_RATIO = 0.2
const SWIPE_VELOCITY = 0.3
const EDGE_DAMPING = 0.3

let swipe: { pointerId: number; startX: number; startY: number; startTime: number; currentX: number; horizontal: boolean | null } | null = null

function onPagesPointerDown(event: PointerEvent): void {
  if (drag.isDragging.value || swipe || !event.isPrimary || event.button !== 0) return
  if ((event.target as HTMLElement).closest('[data-item-id], [data-dock], button, input')) return
  store.select(null)

  swipe = { pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, startTime: performance.now(), currentX: event.clientX, horizontal: null }
  trackAnimated.value = false
}

function onPagesPointerMove(event: PointerEvent): void {
  if (swipe?.pointerId !== event.pointerId || drag.isDragging.value) return

  const dx = event.clientX - swipe.startX
  const dy = event.clientY - swipe.startY

  if (swipe.horizontal === null) {
    if (Math.abs(dx) > SWIPE_DIRECTION_LOCK_PX || Math.abs(dy) > SWIPE_DIRECTION_LOCK_PX) {
      swipe.horizontal = Math.abs(dx) > Math.abs(dy)
      if (swipe.horizontal) (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
    }
    if (swipe.horizontal !== true) return
  }
  if (swipe.horizontal !== true) return

  swipe.currentX = event.clientX

  // Rubber-band at the first and last page, as in the original (damping 0.3).
  const atStart = store.currentPage === 0 && dx > 0
  const atEnd = store.currentPage === store.totalPages - 1 && dx < 0
  const delta = atStart || atEnd ? dx * EDGE_DAMPING : dx

  trackOffset.value = -store.currentPage * pageWidth.value + delta
}

function onPagesPointerCancel(event: PointerEvent): void {
  if (swipe?.pointerId !== event.pointerId) return
  swipe = null
  applyPageOffset(true)
}

function onPagesPointerUp(event: PointerEvent): void {
  if (swipe?.pointerId !== event.pointerId) return
  const state = swipe
  swipe = null

  if (state.horizontal !== true) {
    applyPageOffset(true)
    return
  }

  const dx = state.currentX - state.startX
  const elapsed = Math.max(1, performance.now() - state.startTime)
  const velocity = Math.abs(dx) / elapsed

  const passedDistance = Math.abs(dx) > pageWidth.value * SWIPE_DISTANCE_RATIO
  const passedVelocity = velocity > SWIPE_VELOCITY

  if (passedDistance || passedVelocity) {
    goToPage(dx < 0 ? store.currentPage + 1 : store.currentPage - 1)
  } else {
    applyPageOffset(true)
  }
}

// ---------------------------------------------------------------------------
// Lifecycle
// ---------------------------------------------------------------------------

onMounted(() => {
  measureViewport()
  window.addEventListener('resize', measureViewport)
  window.addEventListener('keydown', onGlobalKeydown)
  applyPageOffset(false)
})


onBeforeUnmount(() => {
  window.removeEventListener('resize', measureViewport)
  window.removeEventListener('keydown', onGlobalKeydown)
  stopPersistFailure()
  if (toastTimer !== null) clearTimeout(toastTimer)
  windows.closeAll()
})

// Keep the track aligned when the page count changes under the user (add/remove cascades).
watch(
  () => [store.currentPage, store.totalPages, pageWidth.value],
  () => applyPageOffset(true),
)

// A folder may exist on the Dock or inside another folder.
watch(openedFolder, (folder) => {
  if (!folder) openedFolderId.value = null
})
</script>

<template>
  <div
    ref="rootRef"
    class="relative h-full w-full select-none overflow-hidden"
    data-desktop-root
    :data-drag-settling="drag.settling.value ? 'true' : undefined"
  >
    <!-- Wallpaper: the real default image, with the documented gradient as the no-image fallback. -->
    <div
      class="absolute inset-0 -z-10 bg-cover bg-center"
      :style="wallpaperUrl ? { backgroundImage: `url(${wallpaperUrl})` } : { background: 'var(--gradient-desktop)' }"
    />

    <!-- Corner controls -->
    <div class="absolute left-4 top-4 z-30 flex items-center gap-2">
      <a
        href="https://github.com/meowv"
        target="_blank"
        rel="noopener noreferrer"
        class="flex h-10 w-10 items-center justify-center rounded-full border border-white/10 bg-black/40 text-white/60 shadow-xl transition-transform hover:scale-110 hover:text-white active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
        aria-label="GitHub"
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M12 .5C5.73.5.5 5.73.5 12c0 5.08 3.29 9.39 7.86 10.91.58.11.79-.25.79-.55v-1.93c-3.2.7-3.88-1.54-3.88-1.54-.52-1.33-1.28-1.68-1.28-1.68-1.05-.72.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.77 2.7 1.26 3.36.96.1-.75.4-1.26.73-1.55-2.55-.29-5.23-1.28-5.23-5.7 0-1.26.45-2.29 1.19-3.1-.12-.29-.52-1.46.11-3.05 0 0 .96-.31 3.15 1.18a10.9 10.9 0 0 1 5.74 0c2.18-1.49 3.14-1.18 3.14-1.18.63 1.59.23 2.76.12 3.05.74.81 1.18 1.84 1.18 3.1 0 4.43-2.69 5.41-5.25 5.69.41.36.78 1.06.78 2.14v3.17c0 .31.2.67.8.55A11.5 11.5 0 0 0 23.5 12C23.5 5.73 18.27.5 12 .5z" />
        </svg>
      </a>

      <button
        type="button"
        class="flex h-10 w-10 items-center justify-center rounded-full border border-white/10 bg-black/40 text-white/60 shadow-xl transition-transform hover:scale-110 hover:text-white active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
        :aria-label="t('desktop.settings')"
        :title="t('desktop.settings')"
        @click="windowHost?.openFeatureWindow('settings')"
      >
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <circle cx="12" cy="12" r="3" />
          <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
        </svg>
      </button>

      <button
        type="button"
        class="flex h-10 w-10 items-center justify-center rounded-full border border-white/10 bg-black/40 text-white/60 shadow-xl transition-transform hover:scale-110 hover:text-white active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
        :aria-label="t('desktop.lock')"
        :title="t('desktop.lock')"
        @click="locked = true"
      >
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <rect x="4" y="10" width="16" height="11" rx="2" /><path d="M8 10V7a4 4 0 0 1 8 0v3" />
        </svg>
      </button>

      <button
        v-if="store.canRollback"
        type="button"
        class="flex h-10 w-10 items-center justify-center rounded-full border border-white/10 bg-black/40 text-white/60 shadow-xl transition-transform hover:scale-110 hover:text-white active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
        :aria-label="t('desktop.undo')"
        :title="t('desktop.undo')"
        @click="store.rollback()"
      >
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <path d="M3 7v6h6" /><path d="M3.5 13a9 9 0 1 0 2.6-6.4L3 9" />
        </svg>
      </button>
    </div>

    <!-- Account avatar. Rendered only for a real session; no dead button for a phase not yet wired. -->
    <div class="absolute right-4 top-4 z-30">
      <button
        v-if="auth.isAuthenticated"
        data-account-avatar
        data-auth-state="in"
        type="button"
        class="flex h-10 w-10 items-center justify-center overflow-hidden rounded-full border border-[#72d565] bg-[#72d565]/80 text-[13px] font-semibold text-black shadow-xl transition-transform hover:scale-110"
        :aria-label="t('profile.title')"
        :title="auth.profile?.username"
        @click="openProfileWindow()"
      >
        <img v-if="avatarSrc" :src="avatarSrc" alt="" class="h-full w-full object-cover" />
        <span v-else>{{ (auth.profile?.username ?? '?').slice(0, 1).toUpperCase() }}</span>
      </button>
      <button
        v-else
        data-account-avatar
        data-auth-state="out"
        type="button"
        class="flex h-10 w-10 items-center justify-center rounded-full border border-white/10 bg-black/40 text-white/60 shadow-xl transition-transform hover:scale-110 hover:text-white active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
        :aria-label="t('desktop.signIn')"
        :title="t('desktop.signIn')"
        @click="openAuthWindow()"
      >
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" />
        </svg>
      </button>
    </div>

    <!-- Search -->
    <DesktopSearch :items="store.flatItems" :t="t" @activate="activate" @open-url="openExternal" />

    <!-- Pages -->
    <div
      class="desktop-pages-area absolute inset-x-0 bottom-0 top-0 touch-pan-y overflow-hidden pb-28 pt-36 md:pb-32 md:pt-56"
      @pointerdown="onPagesPointerDown"
      @pointermove="onPagesPointerMove"
      @pointerup="onPagesPointerUp"
      @pointercancel="onPagesPointerCancel"
      @lostpointercapture.self="onPagesPointerCancel"
    >
      <div class="desktop-pages-track flex h-full" :style="trackStyle">
        <section
          v-for="(page, pageIndex) in displayedPages"
          :key="pageIndex"
          class="flex h-full shrink-0 items-start justify-center overflow-y-auto overflow-x-hidden px-4 pt-1 desktop-scrollbar"
          :style="pageStyle"
          :data-page-drop="pageIndex"
          @contextmenu.prevent="onBlankContext($event, pageIndex)"
        >
          <div class="flex w-full flex-col items-center">
            <div v-if="page.length > 0" class="grid w-full" :style="gridStyle">
              <template v-for="item in page" :key="item.id">
                <DesktopWidgetTile
                  v-if="item.type === 'widget'"
                  :item="item"
                  :is-dragging="drag.draggingId.value === item.id"
                  :is-drop-target="drag.targetId.value === item.id"
                  :is-merge-armed="drag.mergeTargetId.value === item.id"
                  :is-selected="store.selectedId === item.id"
                  @pointerdown="onItemPointerDown($event, item, 'page')"
                  @context="onItemContext($event)"
                  @click="activateWidget(item)"
                >
                  <WidgetRenderer
                    :item="item"
                    :language="settings.language"
                    :t="t"
                    @open-it-tools="windowHost?.openFeatureWindow('it-tools')"
                    @open-detail="activateWidget"
                    @open-url="openExternal"
                  />
                </DesktopWidgetTile>
                <div
                  v-else
                  class="flex items-start justify-center"
                  @pointerdown="onItemPointerDown($event, item, 'page')"
                >
                  <DesktopIcon
                    :item="item"
                    :favicon-base-url="faviconBaseUrl"
                    :is-dragging="drag.draggingId.value === item.id"
                    :is-drop-target="drag.targetId.value === item.id"
                    :is-merge-armed="drag.mergeTargetId.value === item.id"
                    :is-selected="store.selectedId === item.id"
                    @activate="activate"
                    @context="onItemContext($event)"
                  />
                </div>
              </template>

              <!-- Add tile: the original ends every page with a dashed slot (tokens.md §4). -->
              <button
                type="button"
                class="flex items-start justify-center rounded-xl border-0 bg-transparent p-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
                :aria-label="t('desktop.addTile')"
                :title="t('desktop.addTile')"
                @click="openAddMenu({ x: $event.clientX, y: $event.clientY })"
              >
                <span class="flex flex-col items-center">
                  <span
                    class="flex h-[56px] w-[56px] items-center justify-center rounded-[18px] border-2 border-dashed border-white/15 bg-white/[0.06] text-white/25 transition-all hover:scale-110 hover:border-white/30 hover:bg-white/10 hover:text-white/60 md:h-[60px] md:w-[60px]"
                  >
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round">
                      <path d="M12 5v14M5 12h14" />
                    </svg>
                  </span>
                  <span class="mt-1 w-full truncate text-[11px] text-white/30">{{ t('desktop.addTile') }}</span>
                </span>
              </button>
            </div>

            <p v-else class="mt-24 flex flex-col items-center gap-2 text-center">
              <span class="text-[13px] text-white/35">{{ t('desktop.emptyPage') }}</span>
              <span class="text-[11px] text-white/20">{{ t('desktop.emptyPageHint') }}</span>
            </p>
          </div>
        </section>
      </div>
    </div>

    <!-- Page arrows (desktop only, as in the original) -->
    <div class="pointer-events-none absolute inset-y-0 left-0 hidden w-[48px] items-center md:flex">
      <button
        v-show="store.currentPage > 0"
        type="button"
        class="pointer-events-auto ml-1 flex h-10 w-10 items-center justify-center rounded-full border border-white/10 bg-black/20 text-white/70 opacity-0 backdrop-blur-md transition-opacity hover:bg-black/40 hover:opacity-100"
        :aria-label="t('desktop.moveToPage')"
        @click="goToPage(store.currentPage - 1)"
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="m15 18-6-6 6-6" /></svg>
      </button>
    </div>
    <div class="pointer-events-none absolute inset-y-0 right-0 hidden w-[48px] items-center md:flex">
      <button
        v-show="store.currentPage < store.totalPages - 1"
        type="button"
        class="pointer-events-auto ml-1 flex h-10 w-10 items-center justify-center rounded-full border border-white/10 bg-black/20 text-white/70 opacity-0 backdrop-blur-md transition-opacity hover:bg-black/40 hover:opacity-100"
        :aria-label="t('desktop.moveToPage')"
        @click="goToPage(store.currentPage + 1)"
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="m9 6 6 6-6 6" /></svg>
      </button>
    </div>

    <!-- Page dots -->
    <!--
      Dots sit above the Dock. The original's `bottom-[108px]` placed them under the dock's own top
      edge in this build (measured: dock top 954px, dots 953px), so they were invisible. The offset
      here matches where the dots actually appear in the Phase 0 baseline screenshot (≈886px).
    -->
    <div class="pointer-events-none absolute inset-x-0 bottom-[186px] z-20 flex items-center justify-center gap-2 md:bottom-[190px]">
      <button
        v-for="(_page, index) in store.visiblePages"
        :key="index"
        type="button"
        class="pointer-events-auto flex h-6 w-7 items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-white"
        :aria-label="t('desktop.pageIndicator', { current: index + 1, total: store.totalPages })"
        :aria-current="index === store.currentPage"
        :data-page-target="index"
        @click="!drag.consumeClickSuppression() && goToPage(index)"
      >
        <span class="pointer-events-none h-2 w-2 rounded-full transition-all duration-300" :class="index === store.currentPage ? 'scale-125 bg-white' : 'bg-white/35'" />
      </button>
    </div>

    <!-- Dock -->
    <DockBar
      :add-label="t('desktop.add')"
      :favicon-base-url="faviconBaseUrl"
      :items="store.dock"
      :dragging-id="drag.draggingId.value"
      :target-id="drag.targetId.value"
      :merge-target-id="drag.mergeTargetId.value"
      :selected-id="store.selectedId"
      @pointerdown="onItemPointerDown($event.event, $event.item, 'dock')"
      @activate="activate"
      @context="onItemContext($event, true)"
      @add="openAddMenu"
    />

    <!-- Context menus -->
    <DesktopContextMenu
      v-if="context"
      :key="`item-${context.x}-${context.y}`"
      :x="context.x"
      :y="context.y"
      :entries="ITEM_MENU"
      @select="handleItemMenu"
      @close="context = null"
    />
    <DesktopContextMenu
      v-if="blankMenu"
      :key="`blank-${blankMenu.x}-${blankMenu.y}`"
      :x="blankMenu.x"
      :y="blankMenu.y"
      :min-width="200"
      :entries="BLANK_MENU"
      @select="handleBlankMenu"
      @close="blankMenu = null"
    />

    <!-- Folder overlay -->
    <DesktopFolderModal
      v-if="openedFolder"
      :favicon-base-url="faviconBaseUrl"
      :folder="openedFolder"
      :dragging-id="drag.draggingId.value"
      :target-id="drag.targetId.value"
      :merge-target-id="drag.mergeTargetId.value"
      :selected-id="store.selectedId"
      :t="t"
      @close="!drag.consumeClickSuppression() && (openedFolderId = null)"
      @activate="activate"
      @context="onItemContext($event)"
      @pointerdown="onItemPointerDown($event.event, $event.item, 'folder')"
      @rename="openedFolder && store.updateItem(openedFolder.id, { title: $event })"
    />

    <!-- Add / edit dialog -->
    <DesktopItemDialog
      v-if="dialog"
      :mode="dialog.mode"
      :item="dialog.mode === 'edit' ? dialog.item : null"
      :t="t"
      :duplicate="duplicateItem"
      @submit="submitDialog"
      @cancel="dialog = null; duplicateItem = null"
    />

    <!-- Widget gallery -->
    <WidgetGallery v-if="galleryOpen" :t="t" :language="settings.language" @add="onWidgetAdded" @cancel="galleryOpen = false" />

    <!-- Floating windows -->
    <WindowHost ref="windowHost" />

    <!-- Layout sync conflict: three explicit strategies, no silent overwrite. -->


    <!-- Lock screen -->
    <LockScreen
      v-if="locked"
      :wallpaper-url="wallpaperUrl"
      :language="settings.language"
      :hint="t('lockScreen.unlockHint')"
      :web-notice="t('lockScreen.webNotice')"
      @unlock="locked = false"
    />

    <!-- Drag preview: follows the pointer, never binds to layout state. Keyboard drag has no
         pointer sample, so it uses the dimmed source + highlighted target instead of a ghost. -->
    <div
      v-if="drag.draggingItem.value && !drag.isKeyboardDragging.value"
      :ref="drag.bindPreviewElement"
      class="pointer-events-none fixed z-[400] will-change-transform"
      :style="drag.previewStyle.value"
      data-drag-preview
      aria-hidden="true"
    >
      <!-- Scale/opacity are owned by one WAAPI timeline in useDesktopDrag; no class-based scale
           here (Tailwind v4 `scale-*` is a standalone property that `transition-transform` misses). -->
      <div class="h-full w-full origin-center drop-shadow-[0_12px_24px_rgba(0,0,0,0.35)]">
        <DesktopWidgetTile
          v-if="drag.draggingItem.value.type === 'widget'"
          :item="drag.draggingItem.value"
          class="!h-full !w-full"
        />
        <DesktopIcon
          v-else
          :item="drag.draggingItem.value"
          :favicon-base-url="faviconBaseUrl"
          preview
          class="!w-full"
        />
      </div>
    </div>

    <!-- Keyboard drag hint -->
    <div
      v-if="drag.isKeyboardDragging.value"
      class="pointer-events-none fixed left-1/2 top-[132px] z-[600] -translate-x-1/2 rounded-full border border-white/10 bg-black/60 px-4 py-2 text-[12px] text-white/80 backdrop-blur-xl"
      role="status"
    >
      {{ t('desktop.keyboardDragHint') }}
      <span v-if="keyboardTargetTitle" class="ml-2 text-[#72d565]">{{ t('desktop.keyboardDragTarget', { title: keyboardTargetTitle }) }}</span>
    </div>

    <!-- Toast -->
    <div v-if="toast" class="pointer-events-none fixed left-1/2 top-4 z-[600] -translate-x-1/2">
      <div class="glass-panel-dark px-4 py-2 text-[12px] text-white/85">{{ toast }}</div>
    </div>
  </div>
</template>
