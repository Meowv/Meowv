<script setup lang="ts">
import { computed, inject, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import './styles/desktop.css'
import { WIDGET_SIZE_MAP, type DesktopItem, type DesktopLayout, type WidgetSize, type WidgetType } from '@/types/desktop'
import { useDesktopStore } from './stores/desktop'
import { createDefaultConfig, getWidgetDefinition, supportsSize } from './registry/widgetRegistry'
import { buildWidgetSizeMenu, widgetSizeFromMenuId } from './desktop/widgetSizeMenu'
import { canEditItem } from './utils/widgetConfigurable'
import { desktopItemTitle } from './utils/itemTitle'
import { useSettingsStore } from './stores/settings'
import { useAuthStore, useAvatarBlobUrl } from '@/features/account'
import { getFaviconBaseUrl } from '@/features/providers'
import { getDesktopGridMetrics, getGridColumns, getWidgetPixelSize, nearestFolderInsertion } from './engine/gridMetrics'
import { ensurePageCount, findItem, insertAt, locateItem, reorderInsideFolderList, reorderLayout, walk } from './engine/layoutEngine'
import { useDesktopDrag, type KeyboardDirection } from './composables/useDesktopDrag'
import { FOLDER_DROP_OUT_ID, PAGE_DROP_PREFIX } from './engine/collisionEngine'
import type { DragSubject } from './engine/dragEngine'
import { useIdleTimer } from './composables/useIdleTimer'
import { useItemDissolve } from './composables/useItemDissolve'
import DesktopIcon from './desktop/DesktopIcon.vue'
import DesktopWidgetTile from './desktop/DesktopWidgetTile.vue'
import DesktopContextMenu from './desktop/DesktopContextMenu.vue'
import type { MenuEntry } from './desktop/menuTypes'
import DesktopLinkDialog from './desktop/DesktopLinkDialog.vue'
import DesktopFolderModal from './desktop/DesktopFolderModal.vue'
import LockScreen from './desktop/LockScreen.vue'
import WidgetRenderer from './widgets/WidgetRenderer.vue'
import WidgetGallery from './widgets/WidgetGallery.vue'
import WindowHost from './windows/WindowHost.vue'
import { useWindowsStore } from './stores/windows'
import { BOOT_RESULT_KEY } from '@/app/keys'
import { useWallpaperUrl } from '@/features/providers/useWallpaperUrl'
import { DEFAULT_WALLPAPER } from './data/defaultLayout'
import { showToast } from '@/shared/composables/useToast'
import { confirmRequest, requestConfirm } from '@/shared/composables/useConfirm'
import { fallbackColor } from './utils/icon'

/**
 * 桌面外壳。
 *
 * 只负责组合：本组件管理可见区域的布局，并把 store 变更转换为所需的引擎调用。
 * 布局计算、碰撞、拖拽事务与 FLIP 位于 `engine/`，持久化位于 `stores/desktop`。
 * 交互阈值沿用原实现（见 `docs/baseline/behavior.md` §3）：鼠标 8px 激活、
 * 触摸 500ms/10px、碰撞防抖 60/300ms、文件夹合并 500ms、
 * 翻页 10px 方向锁定，距离阈值 20%、速度阈值 0.3px·ms⁻¹。
 */

const store = useDesktopStore()
const settings = useSettingsStore()
const windows = useWindowsStore()
const auth = useAuthStore()
// 头像接口需要 Bearer 鉴权；`<img src>` 无法携带，故通过账号 composable 获取并渲染 blob URL。
const { blobUrl: avatarSrc } = useAvatarBlobUrl()
const windowHost = ref<InstanceType<typeof WindowHost> | null>(null)

const t = (key: string, params?: Record<string, string | number>) => settings.t(key, params)

// ---------------------------------------------------------------------------
// 视口
// ---------------------------------------------------------------------------

const rootRef = ref<HTMLElement | null>(null)
const dissolveLayer = ref<HTMLElement | null>(null)
const dissolve = useItemDissolve(dissolveLayer)
const viewport = ref({ width: 1280, height: 800 })

const metrics = computed(() => getDesktopGridMetrics(viewport.value.width, viewport.value.height))
const columns = computed(() => getGridColumns(viewport.value.width))

const gridStyle = computed(() => ({
  gridTemplateColumns: `repeat(${columns.value}, ${metrics.value.cellSize}px)`,
  gridAutoRows: `${metrics.value.cellSize}px`,
  gap: `${metrics.value.gap}px`,
  // `max-content` 防止固定像素轨道被挤压；父元素负责让网格居中。
  width: 'max-content',
  maxWidth: '100%',
  justifyContent: 'center',
}))

function measureViewport(): void {
  const { innerWidth: width, innerHeight: height } = window
  if (width === viewport.value.width && height === viewport.value.height) return
  viewport.value = { width, height }
  cancelKeyboardDragAndRestoreFocus()
}

// ---------------------------------------------------------------------------
// 壁纸
// ---------------------------------------------------------------------------

const boot = inject(BOOT_RESULT_KEY)
const { url: wallpaperUrl } = useWallpaperUrl(
  () => settings.displayBackgroundImage,
  () => boot?.scopeStorage.value ?? null,
  DEFAULT_WALLPAPER,
)

// provider 层提供 favicon 服务地址。base 为空时，
// `resolveIcon` 会退回到字母图标，不向失败路径发请求。
const faviconBaseUrl = computed(() => getFaviconBaseUrl())

// ---------------------------------------------------------------------------
// 菜单、对话框、文件夹、锁屏
// ---------------------------------------------------------------------------

interface ContextState {
  x: number
  y: number
  item?: DesktopItem
}

const context = ref<ContextState | null>(null)
const openedFolderId = ref<string | null>(null)
const folderTrigger = shallowRef<HTMLElement | null>(null)
const folderPointerOpened = ref(false)
const folderOrigin = shallowRef<DOMRect | null>(null)
const openedFolder = computed(() => store.flatItems.find((item) => item.id === openedFolderId.value && item.type === 'folder'))

type DialogState =
  | { mode: 'add-link'; pageIndex: number; parentFolderId?: string; pointerTrigger?: HTMLElement }
  | { mode: 'add-widget'; pageIndex: number }
  | { mode: 'edit-link'; item: DesktopItem }
  | null

const dialog = ref<DialogState>(null)
const duplicateItem = ref<DesktopItem | null>(null)
const renamingId = ref<string | null>(null)

type WidgetSelection = { type: WidgetType; size: WidgetSize }

const GALLERY_WIDGET_ID = 'gallery-placement'
const galleryWidget = shallowRef<DesktopItem | null>(null)
const galleryFeedback = shallowRef<WidgetSelection | null>(null)

function addGalleryWidget(selection: WidgetSelection, pageIndex: number, beforeId?: string): void {
  const { type, size } = selection
  if (dialog.value?.mode !== 'add-widget' || !supportsSize(type, size)) return
  const previous = store.layout
  if (!store.canAddToPage(pageIndex)) {
    showToast(t('widget.gallery.full'), { kind: 'warning' })
    return
  }
  if (!store.addWidget(type, size, createDefaultConfig(type), pageIndex, beforeId)) {
    showToast(t('desktop.saveFailed'), { kind: 'error' })
    return
  }
  store.saveSnapshot(previous)
  galleryFeedback.value = selection
  if (pageIndex !== store.currentPage) goToPage(pageIndex)
}

function onWidgetAdded(selection: WidgetSelection, event: MouseEvent): void {
  if (event.detail !== 0 && drag.consumeClickSuppression()) return
  if (dialog.value?.mode === 'add-widget') addGalleryWidget(selection, dialog.value.pageIndex)
}

function onWidgetGrab(selection: WidgetSelection, event: PointerEvent): void {
  if (event.button !== 0 || !event.isPrimary || galleryWidget.value || drag.isDragging.value) return
  const item: DesktopItem = {
    id: GALLERY_WIDGET_ID,
    type: 'widget',
    title: '',
    widgetType: selection.type,
    widgetSize: selection.size,
  }
  if (drag.onPointerDown(event, item, 'page', getWidgetPixelSize(selection.size, metrics.value))) {
    galleryWidget.value = item
  }
}

function galleryDestination(targetId: string): { pageIndex: number; beforeId?: string } | null {
  if (targetId.startsWith(PAGE_DROP_PREFIX)) {
    return { pageIndex: Number(targetId.slice(PAGE_DROP_PREFIX.length)) }
  }
  const location = locateItem(store.layout, targetId)
  return location && !location.parentFolderId ? { pageIndex: location.pageIndex, beforeId: targetId } : null
}

function previewGalleryDrop(targetId: string | null): void {
  const item = galleryWidget.value
  const destination = targetId ? galleryDestination(targetId) : null
  if (!item || !destination || !store.canAddToPage(destination.pageIndex)) {
    showPreview(null)
    return
  }
  const { pageIndex, beforeId } = destination
  const pages = ensurePageCount(store.layout.pages, pageIndex)
  const page = pages[pageIndex]!
  const index = beforeId === undefined ? page.length : page.findIndex(({ id }) => id === beforeId)
  if (index < 0) {
    showPreview(null)
    return
  }
  pages[pageIndex] = insertAt(page, index, item)
  showPreview({ pages })
}

// 布局写入失败时 store 已回滚；此处把失败显示出来。
const stopPersistFailure = store.onPersistFailure(() => {
  dissolve.clear()
  showToast(t('desktop.saveFailed'), { kind: 'error' })
})

const locked = ref(false)

useIdleTimer(
  () => {
    locked.value = true
  },
  {
    // `0` 表示“永不锁定”，计时器将其表达为禁用状态。
    enabled: computed(() => !locked.value && settings.lockIdleTimeout > 0),
    timeoutMs: computed(() => settings.lockIdleTimeout * 1000),
  },
)

// ---------------------------------------------------------------------------
// 拖拽
// ---------------------------------------------------------------------------

const previewLayout = shallowRef<DesktopLayout | null>(null)
const displayedFolder = computed(() => {
  const id = openedFolderId.value
  const layout = previewLayout.value
  return (id && layout ? findItem(layout, id) : null) ?? openedFolder.value
})
const displayedPages = computed(() =>
  store.visiblePages.map((page, index) => previewLayout.value?.pages[index] ?? page),
)
const itemsById = computed(() => new Map(store.flatItems.map((item) => [item.id, item])))
watch(itemsById, dissolve.removeRestored)
watch([() => store.currentPage, locked], dissolve.clear)
let previewTarget: string | null = null
let previewGeneration = 0

function showPreview(next: DesktopLayout | null): void {
  if (previewLayout.value === next) return
  const generation = ++previewGeneration
  drag.snapshotForFlip(drag.draggingId.value ?? '')
  previewLayout.value = next
  // Vue 的 nextTick 是微任务：执行时 DOM 已更新，FLIP 可在同一帧开始。
  // 此处再加一次 rAF 会让槽位明显比指针晚一帧。
  void nextTick(() => {
    if (generation === previewGeneration) drag.playFlip()
  })
}

const drag = useDesktopDrag({
  root: rootRef,
  lookupType: (id) => itemsById.value.get(id)?.type ?? null,
  lookupItem: (id) => itemsById.value.get(id) ?? null,
  onPreview: (subject, targetId) => {
    if (previewTarget === targetId) return
    previewTarget = targetId
    if (subject.id === GALLERY_WIDGET_ID) {
      previewGalleryDrop(targetId)
      return
    }
    const source = locateItem(store.layout, subject.id)
    const target = targetId ? locateItem(store.layout, targetId) : null
    if (!target || !source || !targetId || source.pageIndex !== target.pageIndex ||
      source.parentFolderId !== target.parentFolderId || subject.id === targetId) {
      showPreview(null)
      return
    }
    const folderId = source.parentFolderId
    const layout = folderId
      ? { pages: store.layout.pages.map((page, index) => index === source.pageIndex
        ? reorderInsideFolderList(page, folderId, subject.id, targetId) : page) }
      : reorderLayout(store.layout, subject.id, targetId)
    showPreview(layout === store.layout ? null : layout)
  },
  onFinish: () => {
    galleryWidget.value = null
    previewTarget = null
    showPreview(null)
  },
  pageIndex: () => store.currentPage,
  totalPages: () => store.totalPages,
  onCommit: (subject, target) => {
    if (subject.id === GALLERY_WIDGET_ID) {
      const item = galleryWidget.value
      const destination = target.kind === 'to-page'
        ? { pageIndex: target.pageIndex }
        : target.kind === 'reorder' ? galleryDestination(target.targetId) : null
      if (item?.widgetType && item.widgetSize && destination) {
        addGalleryWidget({ type: item.widgetType, size: item.widgetSize }, destination.pageIndex, destination.beforeId)
      } else if (target.kind === 'reorder') {
        showToast(t('desktop.saveFailed'), { kind: 'error' })
      }
      return
    }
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
        if (store.canCreateFolderByMerge) {
          store.mergeToNewFolder(subject.id, target.targetId)
        } else {
          showToast(t('desktop.mergeFolderFull'), { kind: 'warning' })
        }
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
    void nextTick(() => drag.playFlip())
  },
})

const galleryDragging = computed(() => drag.isDragging.value && drag.draggingId.value === GALLERY_WIDGET_ID)
const galleryDropStyle = computed(() => {
  const { cols, rows } = WIDGET_SIZE_MAP[galleryWidget.value?.widgetSize ?? 'medium']
  return { gridColumn: `span ${cols}`, gridRow: `span ${rows}` }
})

const widgetDragIcon = computed(() => {
  const type = drag.draggingItem.value?.widgetType
  return type ? getWidgetDefinition(type)?.icon : undefined
})

const keyboardDropTargetId = computed(() =>
  drag.isKeyboardDragging.value ? drag.targetId.value : null,
)

function onItemPointerDown(event: PointerEvent, item: DesktopItem, container: DragSubject['container']): void {
  if (renamingId.value || drag.isKeyboardDragging.value) return
  drag.onPointerDown(event, item, container)
}

// 键盘拖拽：空格拿起焦点项，方向键选择槽位，Enter 放下，Esc 取消。
const KEYBOARD_DIRECTIONS: Record<string, KeyboardDirection> = {
  ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right',
}
const keyboardTargetTitle = computed(() => {
  const id = drag.targetId.value
  if (!id) return ''
  if (id === FOLDER_DROP_OUT_ID) return t('desktop.keyboardDragOutsideFolder')
  if (id.startsWith(PAGE_DROP_PREFIX)) {
    return t('desktop.moveToPageNumber', { page: Number(id.slice(PAGE_DROP_PREFIX.length)) + 1 })
  }
  const item = itemsById.value.get(id)
  return item ? desktopItemTitle(item, t) : ''
})

function focusDesktopItem(id: string): void {
  rootRef.value?.querySelector<HTMLElement>(`[data-item-id="${CSS.escape(id)}"]`)?.focus({ preventScroll: true })
}

function cancelKeyboardDragAndRestoreFocus(): void {
  if (!drag.isKeyboardDragging.value) return
  const id = drag.draggingId.value
  drag.cancelKeyboardDrag()
  if (id) void nextTick(() => focusDesktopItem(id))
}

function finishKeyboardDrop(id: string): void {
  const location = locateItem(store.layout, id)
  if (!location) return
  const parent = location.parentFolderId ?? null
  const insideOpenFolder = parent === openedFolderId.value
  if (!insideOpenFolder) openedFolderId.value = null
  if (location.pageIndex !== store.currentPage) goToPage(location.pageIndex)
  const focusId = insideOpenFolder ? id : parent ?? id
  void nextTick(() => focusDesktopItem(focusId))
}

function canRename(item: DesktopItem): boolean {
  return item.type === 'link' || item.type === 'folder'
}

function startRename(item: DesktopItem): void {
  if (canRename(item)) renamingId.value = item.id
}

function saveItemName(id: string, value: string | null): void {
  const title = value?.trim()
  const item = itemsById.value.get(id)
  if (item && title && title !== item.title) {
    store.saveSnapshot()
    store.updateItem(id, { title })
  }
}

function finishRename(id: string, title: string | null, restoreFocus: boolean): void {
  if (renamingId.value !== id) return
  renamingId.value = null
  saveItemName(id, title)
  if (restoreFocus) void nextTick(() => focusDesktopItem(id))
}

function onGlobalKeydown(event: KeyboardEvent): void {
  if (event.isComposing || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey ||
    locked.value || dialog.value || renamingId.value || windows.visible.length > 0) return

  if (drag.isKeyboardDragging.value) {
    const direction = KEYBOARD_DIRECTIONS[event.key]
    if (direction) {
      event.preventDefault()
      const id = drag.draggingId.value
      drag.moveKeyboardTarget(direction)
      if (id) {
        void nextTick(() => {
          if (drag.isKeyboardDragging.value) focusDesktopItem(id)
        })
      }
      return
    }
    if (event.key === 'Escape') {
      event.preventDefault()
      cancelKeyboardDragAndRestoreFocus()
      return
    }
    if (event.key === 'Enter') {
      event.preventDefault()
      const id = drag.draggingId.value
      drag.commitKeyboardDrag(!event.shiftKey)
      if (id) finishKeyboardDrop(id)
    } else if (event.key === 'Tab') {
      drag.cancelKeyboardDrag()
    } else if (event.key === ' ') {
      event.preventDefault()
    }
    return
  }

  if ((event.key !== ' ' && event.key !== 'F2') || event.repeat || event.shiftKey || drag.isDragging.value) return
  const tile = document.activeElement
  if (!(tile instanceof HTMLElement) || !tile.hasAttribute('data-item-id') || !rootRef.value?.contains(tile)) return
  const inFolder = Boolean(tile.closest('[data-folder-panel]'))
  if (inFolder !== Boolean(openedFolderId.value)) return
  const item = itemsById.value.get(tile.dataset.itemId ?? '')
  if (!item) return
  if (event.key === 'F2') {
    if (!canRename(item)) return
    event.preventDefault()
    startRename(item)
    return
  }

  event.preventDefault()
  drag.startKeyboardDrag(item, inFolder ? 'folder' : 'page')
}

// ---------------------------------------------------------------------------
// 激活
// ---------------------------------------------------------------------------

function openExternal(url: string): void {
  if (settings.linkOpenMode === 'same-tab') {
    window.location.href = url
    return
  }
  window.open(url, '_blank', 'noopener,noreferrer')
}

/** 点击组件会打开设置；在此之前先抑制拖拽尾随点击。 */
function openWidget(item: DesktopItem): void {
  windowHost.value?.openWidgetDetail(item)
}

function activateWidget(item: DesktopItem): void {
  if (drag.consumeClickSuppression()) return
  openWidget(item)
}

function activate(item: DesktopItem, trigger?: HTMLElement, pointer = false): void {
  if (drag.consumeClickSuppression()) return

  if (item.type === 'folder') {
    folderTrigger.value = trigger ?? null
    folderPointerOpened.value = pointer
    folderOrigin.value = (trigger?.querySelector('[data-icon-tile]') ?? trigger)?.getBoundingClientRect() ?? null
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
// 右键菜单
// ---------------------------------------------------------------------------

const ITEM_MENU = computed<MenuEntry[]>(() => {
  const state = context.value
  if (!state?.item) return []

  const item = state.item
  const entries: MenuEntry[] = []

  if (canRename(item)) {
    entries.push({
      id: 'rename',
      label: t('desktop.rename'),
      icon: ['M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z'],
    })
  }
  if ((item.type === 'link' || item.type === 'widget') && canEditItem(item)) {
    entries.push({
      id: 'edit',
      label: t(item.type === 'widget' ? 'widget.editWidget' : 'desktop.editLink'),
      icon: ['M4 7h16M4 12h16M4 17h16'],
    })
  }

  entries.push(...buildWidgetSizeMenu(item, t))

  // “移动到页面”只在多页时有意义。参考实现不显示当前页，而不是显示禁用行。
  if (store.totalPages > 1) {
    const itemPageIndex = store.layout.pages.findIndex((page) => page.some((entry) => entry.id === item.id))
    let firstOtherPage = true
    store.visiblePages.forEach((_page, index) => {
      if (index === itemPageIndex) return
      entries.push({
        id: `page:${index}`,
        label: t('desktop.moveToPageNumber', { page: index + 1 }),
        divider: firstOtherPage,
        groupLabel: firstOtherPage ? t('desktop.moveToPage') : undefined,
        icon: ['M3 4h18v16H3z', 'M8 4v16'],
      })
      firstOtherPage = false
    })
  }

  if (item.type !== 'app') {
    entries.push({
      id: 'delete',
      label: item.type === 'widget'
        ? t('widget.deleteWidget')
        : item.type === 'folder' ? t('desktop.deleteFolder') : t('desktop.deleteItem'),
      danger: true,
      divider: true,
      icon: ['M3 6h18', 'M19 6v14H5V6', 'M8 6V3h8v3'],
    })
  }

  return entries
})

const blankMenu = ref<{ x: number; y: number; pageIndex: number } | null>(null)

const BLANK_MENU = computed<MenuEntry[]>(() => {
  const addLink: MenuEntry = { id: 'add-link', label: t('desktop.addLink'), icon: ['M12 5v14', 'M5 12h14'] }
  if (openedFolderId.value) return [addLink]
  const entries: MenuEntry[] = [
    addLink,
    { id: 'new-folder', label: t('desktop.newFolder'), icon: ['M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z'] },
    {
      id: 'add-widget',
      label: t('desktop.addWidget'),
      icon: ['M3 3h7v7H3z', 'M14 3h7v7h-7z', 'M3 14h7v7H3z', 'M14 14h7v7h-7z'],
    },
    {
      id: 'explore',
      label: t('explore.title'),
      divider: true,
      icon: ['M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20', 'M2 12h20', 'M12 2c3 3 3 17 0 20'],
    },
    {
      id: 'settings',
      label: t('desktop.wallpaperSettings'),
      icon: ['M2 2h20v20H2z', 'M2 10h20', 'M10 2v8'],
    },
  ]

  if (store.canRollback) {
    entries.push({ id: 'undo', label: t('desktop.undo'), divider: true, icon: ['M9 7 4 12l5 5', 'M4 12h9a7 7 0 1 1-2 5'] })
  }

  return entries
})

function onItemContext(payload: { item: DesktopItem; x: number; y: number }): void {
  if (drag.isDragging.value || dialog.value || windows.visible.length > 0) return
  blankMenu.value = null
  context.value = { ...payload }
}

/**
 * 整个桌面共用一个右键菜单处理器。
 *
 * 只监听页面区域会让顶部条、网格外边距、角落控件和分页圆点成为盲区。
 * 图标会阻止冒泡并打开自己的菜单，因此到达根节点的右键必然发生在空白处。
 * 自带遮罩的浮层（文件夹、锁屏、浮动窗口）被排除；
 * 文本框保留原生菜单，保证粘贴可用。
 */
function onRootContextMenu(event: MouseEvent): void {
  const target = event.target instanceof Element ? event.target : null
  if (target?.closest('[data-window-frame]:not([data-window-id="folder"]), input, textarea, [contenteditable="true"]')) return

  event.preventDefault()
  const insideFolder = Boolean(target?.closest('[data-folder-panel]'))
  if (
    target?.closest('[role="menu"], [data-item-id], [data-lock-screen]') ||
    drag.isDragging.value ||
    dialog.value ||
    windows.visible.length > 0 ||
    Boolean(openedFolderId.value) !== insideFolder ||
    locked.value
  ) return

  if (!rootRef.value?.contains(document.activeElement)) rootRef.value?.focus({ preventScroll: true })
  const pageIndex = Number(target?.closest<HTMLElement>('[data-page-drop]')?.dataset.pageDrop)
  context.value = null
  blankMenu.value = {
    x: event.clientX,
    y: event.clientY,
    pageIndex: Number.isInteger(pageIndex) ? pageIndex : store.currentPage,
  }
}

function openAuthWindow(): void {
  windowHost.value?.openFeatureWindow('auth')
}

function openProfileWindow(): void {
  windowHost.value?.openFeatureWindow('profile')
}

async function handleItemMenu(id: string): Promise<void> {
  const state = context.value
  context.value = null
  if (!state?.item) return

  const item = state.item

  if (id === 'rename') {
    startRename(item)
    return
  }
  if (id === 'edit') {
    if (item.type === 'widget') {
      windowHost.value?.openWidgetConfig(item)
      return
    }
    if (item.type === 'link') {
      duplicateItem.value = null
      dialog.value = { mode: 'edit-link', item }
    }
    return
  }
  // 尺寸切换即时生效：先存快照以支持撤销，再用 updateItem 走统一清洗与持久化。
  if (id.startsWith('size:')) {
    const size = widgetSizeFromMenuId(id, item)
    if (size) {
      store.saveSnapshot()
      store.updateItem(item.id, { widgetSize: size })
    }
    return
  }
  if (id.startsWith('page:')) {
    const pageIndex = Number.parseInt(id.slice(5), 10)
    if (Number.isFinite(pageIndex)) store.moveToPage(item.id, pageIndex)
    return
  }
  if (id === 'delete') {
    const folderItemIds = new Set(item.type === 'folder' ? Array.from(walk(item.children ?? []), ({ id }) => id) : [])
    const label = t(item.type === 'folder' ? 'desktop.deleteFolder' : 'desktop.deleteItem')
    // 删除前走应用内确认，避免浏览器原生弹窗破坏桌面体验。
    const confirmed = await requestConfirm({
      title: label,
      message: folderItemIds.size
        ? t('desktop.deleteFolderWithItems', { title: item.title, count: folderItemIds.size })
        : t('desktop.deleteConfirm', { title: item.title }),
      confirmLabel: label,
      cancelLabel: t('common.cancel'),
      tone: 'danger',
    })
    const current = itemsById.value.get(item.id)
    if (!confirmed || !current || current.type === 'app') return
    if (current.type === 'folder' && [...walk(current.children ?? [])].some(({ id }) => !folderItemIds.has(id))) {
      showToast(t('desktop.deleteFolderChanged'), { kind: 'warning' })
      return
    }
    const element = rootRef.value?.querySelector<HTMLElement>(`[data-item-id="${CSS.escape(item.id)}"]`)
    const tile = current.type === 'widget' ? element : element?.querySelector<HTMLElement>('[data-icon-tile]')
    store.saveSnapshot()
    store.removeItem(item.id)
    if (tile && !tile.closest('[inert], [data-drag-preview], [data-folder-panel]')) {
      const color = current.iconColor || fallbackColor(current.url || current.widgetType || current.title)
      dissolve.play(item.id, tile, color, current.type === 'link' ? 'icon' : 'tile')
    }
    if (openedFolderId.value === item.id) openedFolderId.value = null
  }
}

function openFolderLinkDialog(pointerTrigger?: HTMLElement): void {
  if (!openedFolderId.value) return
  duplicateItem.value = null
  dialog.value = { mode: 'add-link', pageIndex: store.currentPage, parentFolderId: openedFolderId.value, pointerTrigger }
}

function canCloseFolder(): boolean {
  return !dialog.value && !context.value && !blankMenu.value && !confirmRequest.value &&
    !windows.visible.length && !locked.value && !drag.isDragging.value && !drag.consumeClickSuppression()
}

function handleBlankMenu(id: string): void {
  const state = blankMenu.value
  blankMenu.value = null
  if (!state) return

  if (id === 'add-link' && openedFolderId.value) {
    openFolderLinkDialog()
    return
  }
  if (id === 'new-folder') {
    createDesktopFolder(state)
    return
  }
  if (id === 'add-link' || id === 'add-widget') {
    duplicateItem.value = null
    galleryFeedback.value = null
    dialog.value = { mode: id, pageIndex: state.pageIndex }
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
// 对话框提交
// ---------------------------------------------------------------------------

function createDesktopFolder({ pageIndex, x, y }: NonNullable<typeof blankMenu.value>): void {
  const titles = new Set(store.layout.pages.flatMap((page) =>
    page.filter((item) => item.type === 'folder').map((item) => item.title),
  ))
  const base = t('desktop.untitledFolder')
  let title = base
  for (let suffix = 2; titles.has(title); suffix++) title = `${base} ${suffix}`

  const grid = rootRef.value?.querySelector<HTMLElement>(`[data-page-drop="${pageIndex}"] [data-drag-grid]`)
  const rect = grid?.getBoundingClientRect()
  const { cellSize, gap } = metrics.value
  const pitch = cellSize + gap
  const index = rect && nearestFolderInsertion(store.layout.pages[pageIndex] ?? [], columns.value, {
    col: Math.max(0, Math.min(columns.value - 1, Math.round((x - rect.left - cellSize / 2) / pitch))),
    row: Math.max(0, Math.round((y - rect.top - cellSize / 2) / pitch)),
  })
  const previous = store.layout
  const folder = store.createFolder(title, pageIndex, index)
  if (!folder) {
    showToast(t('desktop.full'), { kind: 'warning' })
    return
  }
  store.saveSnapshot(previous)
  startRename(folder)
}

function closeLinkDialog(added = false): void {
  const state = dialog.value
  dialog.value = null
  duplicateItem.value = null
  const existingId = state?.mode === 'edit-link' ? state.item.id : undefined
  void nextTick(() => {
    if (added) {
      const folder = state?.mode === 'add-link' && state.parentFolderId
        ? rootRef.value?.querySelector<HTMLElement>('[data-folder-dropout]')
        : null
      const returnFocus = folder ?? rootRef.value
      returnFocus?.focus({ preventScroll: true })
      return
    }
    if (existingId) focusDesktopItem(existingId)
    if (!rootRef.value?.contains(document.activeElement)) rootRef.value?.focus({ preventScroll: true })
  })
}

function submitLink(value: { title: string; url: string; icon: string }): void {
  const state = dialog.value
  if (!state || state.mode === 'add-widget') return

  if (state.mode === 'edit-link') {
    const current = itemsById.value.get(state.item.id)
    if (!current) {
      showToast(t('desktop.saveFailed'), { kind: 'error' })
      return
    }
    if (value.url !== current.url) {
      const parent = locateItem(store.layout, current.id)?.parentFolderId
      const duplicate = store.checkDuplicate(value.url, parent)
      if (duplicate && duplicate.id !== current.id) {
        duplicateItem.value = duplicate
        return
      }
    }
    if (value.title !== current.title || value.url !== current.url || value.icon !== (current.icon ?? '')) {
      store.saveSnapshot()
      store.updateItem(current.id, value)
    }
    closeLinkDialog()
    return
  }

  if (!store.canAddToPage(state.pageIndex) || (state.parentFolderId && !itemsById.value.has(state.parentFolderId))) {
    showToast(t('desktop.full'), { kind: 'warning' })
    return
  }
  const item: DesktopItem = {
    id: `link-${typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : Date.now()}`,
    type: 'link',
    ...value,
  }
  const previous = store.layout
  const duplicate = store.addItem(item, state.pageIndex, state.parentFolderId)
  if (duplicate) {
    duplicateItem.value = duplicate
    return
  }
  store.saveSnapshot(previous)
  closeLinkDialog(true)
}

// ---------------------------------------------------------------------------
// 翻页：轨道位移、滑动、圆点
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

// 滑动状态
const SWIPE_DIRECTION_LOCK_PX = 10
const SWIPE_DISTANCE_RATIO = 0.2
const SWIPE_VELOCITY = 0.3
const EDGE_DAMPING = 0.3

let swipe: { pointerId: number; startX: number; startY: number; startTime: number; currentX: number; horizontal: boolean | null } | null = null

function onPagesPointerDown(event: PointerEvent): void {
  if (renamingId.value || drag.isDragging.value || swipe || !event.isPrimary || event.button !== 0) return
  if ((event.target as HTMLElement).closest('[data-item-id], button, input')) return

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

  // 首页和末页做橡皮筋回弹，与原实现一致（阻尼 0.3）。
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
// 生命周期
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
  windows.closeAll()
})

// 页数在用户操作中变化时（增删引起级联），保持轨道对齐。
watch(
  () => [store.currentPage, store.totalPages, pageWidth.value],
  () => applyPageOffset(true),
)

// 文件夹可能在打开期间消失（最后一个子项移出，或文件夹被删除）。
watch(openedFolder, (folder) => {
  if (!folder) openedFolderId.value = null
})
watch([() => store.currentPage, openedFolderId, itemsById], () => {
  const id = renamingId.value
  if (!id) return
  const location = locateItem(store.layout, id)
  if (!location || location.pageIndex !== store.currentPage ||
    (location.parentFolderId ?? null) !== openedFolderId.value) renamingId.value = null
})
</script>

<template>
  <div
    ref="rootRef"
    class="relative h-full w-full select-none overflow-hidden"
    data-desktop-root
    tabindex="-1"
    :data-drag-settling="drag.settling.value ? 'true' : undefined"
    @pointerdown.capture="drag.cancelKeyboardDrag"
    @contextmenu="onRootContextMenu"
  >
    <!-- 壁纸：使用真实默认图片，文档规定的渐变仅作为无图时的回退。 -->
    <div
      class="absolute inset-0 -z-10 bg-cover bg-center"
      :style="wallpaperUrl ? { backgroundImage: `url(${wallpaperUrl})` } : { background: 'var(--gradient-desktop)' }"
    />
    <div ref="dissolveLayer" class="pointer-events-none absolute inset-0 z-[220] overflow-hidden" aria-hidden="true" />

    <!-- 角落控件 -->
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

    <!-- 账号头像：仅在真实会话下渲染；未接通的阶段不放置无效按钮。 -->
    <div class="absolute right-4 top-4 z-30">
      <button
        v-if="auth.isAuthenticated"
        data-account-avatar
        data-auth-state="in"
        type="button"
        class="flex h-10 w-10 items-center justify-center overflow-hidden rounded-full bg-transparent text-[13px] font-semibold text-white transition-transform hover:scale-110 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
        :aria-label="t('profile.title')"
        :title="auth.profile?.email"
        @click="openProfileWindow()"
      >
        <img v-if="avatarSrc" :src="avatarSrc" alt="" class="h-8 w-8 rounded-full object-cover" />
        <span v-else>{{ (auth.profile?.email ?? '?').slice(0, 1).toUpperCase() }}</span>
      </button>
      <button
        v-else
        data-account-avatar
        data-auth-state="out"
        type="button"
        class="flex h-10 w-10 items-center justify-center rounded-full bg-transparent text-white/60 transition-transform hover:scale-110 hover:text-white active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
        :aria-label="t('desktop.signIn')"
        :title="t('desktop.signIn')"
        @click="openAuthWindow()"
      >
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" />
        </svg>
      </button>
    </div>

    <!-- 页面 -->
    <div
      class="desktop-pages-area absolute inset-x-0 bottom-0 top-0 touch-pan-y overflow-hidden pb-14 pt-20 md:pb-16 md:pt-24"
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
          class="flex h-full shrink-0 items-start justify-center overflow-y-auto overflow-x-hidden px-4 no-scrollbar"
          :style="pageStyle"
          :data-page-drop="pageIndex"
          :inert="pageIndex !== store.currentPage"
        >
          <div class="flex w-full flex-col items-center pt-2">
            <div class="grid w-full" :style="gridStyle" data-drag-grid>
              <template v-for="item in page" :key="item.id">
                <div
                  v-if="item.id === GALLERY_WIDGET_ID"
                  class="pointer-events-none rounded-[var(--radius-widget)] border border-dashed border-white/50 bg-white/10"
                  :style="galleryDropStyle"
                  data-gallery-drop-slot
                  aria-hidden="true"
                />
                <DesktopWidgetTile
                  v-else-if="item.type === 'widget'"
                  :item="item"
                  :is-dragging="drag.draggingId.value === item.id"
                  :is-drop-target="keyboardDropTargetId === item.id"
                  tabindex="0"
                  class="focus-visible:outline-2 focus-visible:outline-white/70"
                  @pointerdown="onItemPointerDown($event, item, 'page')"
                  @context="onItemContext($event)"
                  @keydown.enter.self="!drag.isKeyboardDragging.value && activateWidget(item)"
                  @click="activateWidget(item)"
                >
                  <WidgetRenderer
                    :item="item"
                    :language="settings.language"
                    :t="t"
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
                    :renaming="renamingId === item.id"
                    :favicon-base-url="faviconBaseUrl"
                    :is-dragging="drag.draggingId.value === item.id"
                    :is-drop-target="keyboardDropTargetId === item.id"
                    :is-folder-drop-target="item.type === 'folder' && drag.mergeTargetId.value === item.id"
                    @activate="activate"
                    @rename="(title, restore) => finishRename(item.id, title, restore)"
                    @context="onItemContext($event)"
                  />
                </div>
              </template>
            </div>
          </div>
        </section>
      </div>
    </div>

    <!-- 翻页箭头（同原实现，仅桌面端） -->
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

    <!-- 分页圆点：下方已无其他内容，固定在底边。 -->
    <div class="pointer-events-none absolute inset-x-0 bottom-4 z-20 flex items-center justify-center md:bottom-5">
      <div class="desktop-page-dots relative flex" :style="{ '--desktop-page-index': store.currentPage }">
        <button
          v-for="(_page, index) in store.visiblePages"
          :key="index"
          type="button"
          class="desktop-page-dot-button pointer-events-auto flex h-6 items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-white"
          :aria-label="t('desktop.pageIndicator', { current: index + 1, total: store.totalPages })"
          :aria-current="index === store.currentPage"
          :data-page-target="index"
          @click="!drag.consumeClickSuppression() && goToPage(index)"
        >
          <span class="pointer-events-none size-2 rounded-full bg-white/35" />
        </button>
        <span class="desktop-page-dot-current absolute rounded-full bg-white" aria-hidden="true" />
      </div>
    </div>

    <!-- 右键菜单 -->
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

    <!-- 文件夹浮层 -->
    <DesktopFolderModal
      v-if="displayedFolder"
      :key="displayedFolder.id"
      :favicon-base-url="faviconBaseUrl"
      :folder="displayedFolder"
      :trigger="folderTrigger"
      :pointer-opened="folderPointerOpened"
      :origin="folderOrigin"
      :can-close="canCloseFolder"
      :renaming-id="renamingId"
      :dragging-id="drag.draggingId.value"
      :target-id="keyboardDropTargetId"
      :keyboard-dragging="drag.isKeyboardDragging.value"
      :t="t"
      @close="openedFolderId = null"
      @activate="activate"
      @context="onItemContext($event)"
      @pointerdown="onItemPointerDown($event.event, $event.item, 'folder')"
      @rename="saveItemName"
      @rename-child="finishRename"
      @add="openFolderLinkDialog"
    />

    <Transition name="widget-gallery">
      <WidgetGallery
        v-if="dialog?.mode === 'add-widget'"
        :t="t"
        :language="settings.language"
        :metrics="metrics"
        :dragging="galleryDragging"
        :last-added="galleryFeedback"
        @add="onWidgetAdded"
        @grab="onWidgetGrab"
        @cancel="dialog = null"
      />
    </Transition>
    <DesktopLinkDialog
      v-if="dialog && dialog.mode !== 'add-widget'"
      :key="dialog.mode"
      :item="dialog.mode === 'edit-link' ? dialog.item : undefined"
      :pointer-return-focus="dialog.mode === 'add-link' ? dialog.pointerTrigger : undefined"
      :favicon-base-url="faviconBaseUrl"
      :t="t"
      :duplicate="duplicateItem"
      @submit="submitLink"
      @clear-error="duplicateItem = null"
      @cancel="closeLinkDialog()"
    />

    <!-- 浮动窗口 -->
    <WindowHost ref="windowHost" />

    <!-- 布局同步冲突：三种明确策略，不静默覆盖。 -->


    <!-- 锁屏 -->
    <LockScreen
      v-if="locked"
      :wallpaper-url="wallpaperUrl"
      :language="settings.language"
      :hint="t('lockScreen.unlockHint')"
      :web-notice="t('lockScreen.webNotice')"
      @unlock="locked = false"
    />

    <!-- 拖拽预览跟随指针，不绑定布局状态；键盘拖拽没有指针采样，
         改用淡出的源项 + 高亮的目标代替残影。 -->
    <div
      v-if="drag.draggingItem.value && !drag.isKeyboardDragging.value"
      :ref="drag.bindPreviewElement"
      class="pointer-events-none fixed z-[400] will-change-transform"
      :style="drag.previewStyle.value"
      data-drag-preview
      aria-hidden="true"
      inert
    >
      <!-- 缩放/透明度由 useDesktopDrag 中唯一的 WAAPI 时间线控制；此处不按类名缩放
           （Tailwind v4 的 `scale-*` 是独立属性，`transition-transform` 不会过渡）。 -->
      <div class="h-full w-full origin-center drop-shadow-[0_16px_50px_rgba(0,0,0,0.4)]">
        <DesktopWidgetTile
          v-if="drag.draggingItem.value.type === 'widget'"
          :item="drag.draggingItem.value"
          :preview="drag.draggingItem.value.id === GALLERY_WIDGET_ID"
          class="!h-full !w-full"
          :class="galleryDragging && !previewLayout ? 'outline-2 -outline-offset-2 outline-red-400/70' : ''"
        >
          <WidgetRenderer
            v-if="drag.draggingItem.value.id === GALLERY_WIDGET_ID"
            :item="drag.draggingItem.value"
            :language="settings.language"
            :t="t"
            preview
          />
          <div v-else class="flex h-full w-full flex-col items-center justify-center gap-1 px-2 text-center">
            <span v-if="widgetDragIcon" class="text-xl">{{ widgetDragIcon }}</span>
            <span class="w-full truncate text-xs font-medium text-white">
              {{ desktopItemTitle(drag.draggingItem.value, t) }}
            </span>
          </div>
        </DesktopWidgetTile>
        <DesktopIcon
          v-else
          :item="drag.draggingItem.value"
          :favicon-base-url="faviconBaseUrl"
          :is-merge-armed="Boolean(drag.mergeTargetId.value)"
          preview
          class="!w-full"
        />
      </div>
    </div>

    <!-- 键盘拖拽提示 -->
    <div
      v-if="drag.isKeyboardDragging.value"
      class="pointer-events-none fixed left-1/2 top-14 z-[600] -translate-x-1/2 rounded-full border border-white/10 bg-black/60 px-4 py-2 text-[12px] text-white/80 backdrop-blur-xl md:top-16"
      role="status"
    >
      {{ t('desktop.keyboardDragHint') }}
      <span v-if="keyboardTargetTitle" class="ml-2 text-[#72d565]">{{ t('desktop.keyboardDragTarget', { title: keyboardTargetTitle }) }}</span>
    </div>

  </div>
</template>
