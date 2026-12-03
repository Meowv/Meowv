<script setup lang="ts">
import { computed, inject, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import './styles/desktop.css'
import { DESKTOP_LIMITS, type DesktopItem, type DesktopLayout, type WidgetSize } from '@/domain/desktop'
import { useDesktopFolder } from './shell/useDesktopFolder'
import { useDesktopMenu } from './shell/useDesktopMenu'
import { useDesktopRename } from './shell/useDesktopRename'
import { useDesktopKeyboard } from './shell/useDesktopKeyboard'
import { usePageSwipe } from './shell/usePageSwipe'
import { GALLERY_WIDGET_ID, useWidgetGallery } from './shell/useWidgetGallery'
import { useDesktopStore } from './stores/desktop'
import { getWidgetDefinition } from '@/features/widgets'
import { desktopItemTitle } from './items/itemTitle'
import { usePreferencesStore } from '@/features/preferences'
import { useAuthStore, useAvatarBlobUrl } from '@/features/account'
import { getFaviconBaseUrl } from '@/shared/site-icons/icons'
import { getDesktopGridMetrics, getGridColumns, getWidgetPixelSize } from './engine/gridMetrics'
import { findItem, locateItem, reorderInsideFolderList, reorderLayout } from './engine/layoutEngine'
import { useDesktopDrag } from './composables/useDesktopDrag'
import type { DragSubject } from './engine/dragEngine'
import { useIdleTimer } from './composables/useIdleTimer'
import { useItemDissolve } from './composables/useItemDissolve'
import DesktopIcon from './items/DesktopIcon.vue'
import DesktopWidgetTile from './items/DesktopWidgetTile.vue'
import DesktopContextMenu from './items/DesktopContextMenu.vue'
import DesktopLinkDialog from './items/DesktopLinkDialog.vue'
import DesktopFolderModal from './items/DesktopFolderModal.vue'
import LockScreen from './items/LockScreen.vue'
import { WidgetRenderer, WidgetGallery, WidgetWindowLayer, type WidgetHost } from '@/features/widgets'
import type { WindowGateway } from '@/contracts/windows'
import type { WidgetConfig } from '@/domain/widget'
import WindowHost from '@/app/windows/WindowHost.vue'
import { useWindowsStore } from '@/app/windows/windows'
import { BOOT_RESULT_KEY } from '@/contracts/boot'
import { DEFAULT_WALLPAPER, useWallpaperUrl } from '@/features/wallpaper'
import { showToast } from '@/shared/composables/useToast'
import { confirmRequest } from '@/shared/composables/useConfirm'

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
const settings = usePreferencesStore()
const windows = useWindowsStore()
const auth = useAuthStore()
// 头像接口需要 Bearer 鉴权；`<img src>` 无法携带，故通过账号 composable 获取并渲染 blob URL。
const { blobUrl: avatarSrc } = useAvatarBlobUrl()
const windowHost = ref<InstanceType<typeof WindowHost> | null>(null)
const widgetWindows = ref<InstanceType<typeof WidgetWindowLayer> | null>(null)
const windowGateway: WindowGateway = {
  openWindow: (...args) => windowHost.value?.openWindow(...args),
  closeWindow: (...args) => windowHost.value?.closeWindow(...args),
  payloadFor: (id) => windowHost.value?.payloadFor(id),
}
const widgetHost: WidgetHost = {
  canAddWidget: () => store.flatItems.length < DESKTOP_LIMITS.maxItems,
  addWidget(type, size, config) {
    store.saveSnapshot()
    store.addWidget(type, size, config, store.currentPage)
  },
  updateConfig(id, config, snapshot) {
    if (snapshot) store.saveSnapshot()
    store.updateWidgetConfig(id, config)
  },
}
function saveWidgetConfig(id: string, config: WidgetConfig, size: WidgetSize) {
  store.saveSnapshot()
  store.updateItem(id, { widgetConfig: config, widgetSize: size })
}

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

// favicon 地址为空时，图标降级为站点首字母。
const faviconBaseUrl = computed(() => getFaviconBaseUrl())

// ---------------------------------------------------------------------------
// 菜单、对话框、文件夹、锁屏
// ---------------------------------------------------------------------------

function focusDesktopItem(id: string): void {
  rootRef.value?.querySelector<HTMLElement>(`[data-item-id="${CSS.escape(id)}"]`)?.focus({ preventScroll: true })
}

const itemsById = computed(() => new Map(store.flatItems.map((item) => [item.id, item])))
const {
  openedFolderId, openedFolder, folderTrigger, folderPointerOpened, folderOrigin, openFolder,
  dialog, duplicateItem, openFolderLinkDialog, createDesktopFolder, closeLinkDialog, submitLink,
} = useDesktopFolder({
  store, rootRef, t, itemsById, metrics, columns, startRename: (item) => startRename(item), focusDesktopItem,
})
const { renamingId, canRename, startRename, saveItemName, finishRename } =
  useDesktopRename(store, openedFolderId, itemsById, focusDesktopItem)
const { trackStyle, pageStyle, goToPage, onPagesPointerDown, onPagesPointerMove, onPagesPointerCancel, onPagesPointerUp } =
  usePageSwipe(store, viewport, () => !!renamingId.value || drag.isDragging.value)
const {
  galleryWidget, galleryFeedback, onWidgetAdded, onWidgetGrab, previewGalleryDrop,
  commit: commitGallery, galleryDragging, galleryDropStyle,
} = useWidgetGallery({
  store, metrics, getDrag: () => drag,
  pageIndexForGallery: () => dialog.value?.mode === 'add-widget' ? dialog.value.pageIndex : undefined,
  goToPage, showPreview, t,
})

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
      commitGallery(target)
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

const widgetDragIcon = computed(() => {
  const type = drag.draggingItem.value?.widgetType
  return type ? getWidgetDefinition(type)?.meta.icon : undefined
})

const { keyboardDropTargetId, keyboardTargetTitle, cancelKeyboardDragAndRestoreFocus } =
  useDesktopKeyboard({
    store, drag, rootRef, itemsById, openedFolderId, t, goToPage, canRename, startRename, focusDesktopItem,
    blocked: () => locked.value || !!dialog.value || !!renamingId.value || windows.visible.length > 0,
  })

function onItemPointerDown(event: PointerEvent, item: DesktopItem, container: DragSubject['container']): void {
  if (renamingId.value || drag.isKeyboardDragging.value) return
  drag.onPointerDown(event, item, container)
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
  widgetWindows.value?.openWidgetDetail(item)
}

function activateWidget(item: DesktopItem): void {
  if (drag.consumeClickSuppression()) return
  openWidget(item)
}

function activate(item: DesktopItem, trigger?: HTMLElement, pointer = false): void {
  if (drag.consumeClickSuppression()) return

  if (item.type === 'folder') {
    openFolder(item, trigger, pointer)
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

const { context, blankMenu, ITEM_MENU, BLANK_MENU, onItemContext, onRootContextMenu, handleItemMenu, handleBlankMenu } =
  useDesktopMenu({
    store, rootRef, itemsById, openedFolderId, locked, t, dissolve,
    blocked: () => drag.isDragging.value || !!dialog.value || windows.visible.length > 0,
    canRename, startRename, openFolderLinkDialog, createDesktopFolder,
    openWidgetConfig: (item) => widgetWindows.value?.openWidgetConfig(item),
    openFeatureWindow: (id) => windowHost.value?.openFeatureWindow(id),
    openLinkEdit: (item) => {
      duplicateItem.value = null
      dialog.value = { mode: 'edit-link', item }
    },
    openCreationDialog: (mode, pageIndex) => {
      duplicateItem.value = null
      galleryFeedback.value = null
      dialog.value = { mode, pageIndex }
    },
  })

function openAuthWindow(): void {
  windowHost.value?.openFeatureWindow('auth')
}

function openProfileWindow(): void {
  windowHost.value?.openFeatureWindow('profile')
}

function canCloseFolder(): boolean {
  return !dialog.value && !context.value && !blankMenu.value && !confirmRequest.value &&
    !windows.visible.length && !locked.value && !drag.isDragging.value && !drag.consumeClickSuppression()
}

// ---------------------------------------------------------------------------
// 生命周期
// ---------------------------------------------------------------------------

onMounted(() => {
  measureViewport()
  window.addEventListener('resize', measureViewport)
})

onBeforeUnmount(() => {
  window.removeEventListener('resize', measureViewport)
  stopPersistFailure()
  windows.closeAll()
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
        :pixel-size="(size) => getWidgetPixelSize(size, metrics)"
        :dragging="galleryDragging"
        :last-added="galleryFeedback"
        @add="onWidgetAdded"
        @grab="onWidgetGrab"
        @cancel="dialog = null"
      >
        <template #preview="{ item }">
          <DesktopWidgetTile :item="item" preview class="gallery-tile-content absolute top-0 left-0 origin-top-left" aria-hidden="true" inert>
            <WidgetRenderer :item="item" :language="settings.language" :t="t" preview />
          </DesktopWidgetTile>
        </template>
      </WidgetGallery>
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
    <WidgetWindowLayer
      ref="widgetWindows"
      v-slot="{ resolveWindow }"
      :windows="windowGateway"
      :host="widgetHost"
      :language="settings.language"
      :t="t"
      :find-item="(id) => itemsById.get(id)"
      :item-title="(item) => desktopItemTitle(item, t)"
      :save-config="saveWidgetConfig"
    >
      <WindowHost ref="windowHost" :t="t" :resolve-window="resolveWindow" />
    </WidgetWindowLayer>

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
