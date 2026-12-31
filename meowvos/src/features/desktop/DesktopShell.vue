<script setup lang="ts">
import { routerKey } from 'vue-router';
import { cancelCameraTransfer } from '@/features/camera';
import { useDesktopChat } from '@/features/chat';
import { UiIcon } from '@/shared/icons';
import {
  computed,
  inject,
  nextTick,
  onBeforeUnmount,
  onMounted,
  provide,
  ref,
  shallowRef,
  watch,
} from 'vue';
import './styles/desktop.css';
import {
  DESKTOP_LIMITS,
  type DesktopItem,
  type DesktopLayout,
  type DesktopPosition,
  type DesktopScrollDirection,
  type WidgetSize,
} from '@/domain/desktop';
import { APPS_APP_ID, appShortcut, getSystemApp, WIDGETS_APP_ID } from '@/domain/systemApps';
import { useDesktopFolder } from './shell/useDesktopFolder';
import { useDesktopNotes } from './shell/useDesktopNotes';
import { openNoteWindow, useNotesStore } from '@/features/notes';
import { useDesktopMenu } from './shell/useDesktopMenu';
import { useDesktopRename } from './shell/useDesktopRename';
import { useDesktopKeyboard } from './shell/useDesktopKeyboard';
import { usePageSwipe } from './shell/usePageSwipe';
import { usePageWheel } from './shell/usePageWheel';
import { usePageViewport } from './shell/usePageViewport';
import { GALLERY_WIDGET_ID, useWidgetGallery } from './shell/useWidgetGallery';
import { useDesktopStore } from './stores/desktop';
import { getWidgetDefinition } from '@/features/widgets';
import { desktopItemTitle } from './items/itemTitle';
import { compactFolderSide, folderCoverLinks } from './items/icon';
import { SystemMenuBar, type SystemPanel } from '@/features/menu-bar';
import { ControlCenter, useControlCenterStore, useControlRuntime } from '@/features/control-center';
import WidgetCenter from './widget-center/WidgetCenter.vue';
import { useWidgetCenterStore } from './widget-center/widgetCenterStore';
import { isCenterWidgetId } from './widget-center/widgetCenterLayout';
import { usePreferencesStore } from '@/features/preferences';
import { SIGN_OUT_REQUEST, useAuthStore, useAvatarBlobUrl } from '@/features/account';
import { useSyncStore } from '@/features/layout-sync';
import { getFaviconBaseUrl, resolveIcon } from '@/shared/site-icons/icons';
import { effectiveTimeZone } from '@/shared/time/timeZones';
import type { AppIconName, UiIconName } from '@/shared/icons/types';
import {
  getDesktopGridMetrics,
  getGridColumns,
  getWidgetPixelSize,
  itemSpan,
  resolvePageSlots,
  samePosition,
  type GridSlot,
} from './engine/gridMetrics';
import {
  applyPageSlots,
  planCrossPagePlacement,
  planPageInsertion,
  planPageReflow,
  type PageReflow,
} from './engine/freePlacement';
import { findItem, locateItem, reorderInsideFolderList } from './engine/layoutEngine';
import { FlipManager, toFlipRect } from './engine/flipAnimation';
import { DOCK_DROP_PREFIX, dockPreviewPins, useDesktopDrag } from './composables/useDesktopDrag';
import type { DragSubject } from './engine/dragEngine';
import { useIdleTimer } from './composables/useIdleTimer';
import { ITEM_DISSOLVE, useItemDissolve } from '@/shared/composables/useItemDissolve';
import DesktopIcon from './items/DesktopIcon.vue';
import DesktopWidgetTile from './items/DesktopWidgetTile.vue';
import ContextMenu from '@/shared/ui/ContextMenu.vue';
import DesktopLinkDialog from './items/DesktopLinkDialog.vue';
import DesktopFolderModal from './items/DesktopFolderModal.vue';
import LockScreen from './items/LockScreen.vue';
import SpaceLockHint from './shell/SpaceLockHint.vue';
import { addGuideWidget, guideKey, useGuide } from './guide/useGuide';
import GuideOverlay from './guide/GuideOverlay.vue';
import DesktopStarterGuide from './shell/DesktopStarterGuide.vue';
import { useDesktopStarterGuide } from './shell/useDesktopStarterGuide';
import {
  SPACE_LOCK_CONFIRM_MS,
  SPACE_LOCK_HOLD_MS,
  SPACE_LOCK_SETTLE_MS,
  type SpaceLockPhase,
} from './shell/spaceLock';
import {
  hasCountdownTarget,
  WidgetRenderer,
  WidgetWindowLayer,
  type WidgetHost,
} from '@/features/widgets';
import WidgetGalleryWindow from './shell/WidgetGalleryWindow.vue';
import SidebarAction from '@/shared/ui/desktop-window/SidebarAction.vue';
import { windowSidebarState } from '@/shared/ui/desktop-window/sidebar';
import type {
  AppLauncherHost,
  DockPin,
  WindowGateway,
  WindowView,
  WindowViewSource,
} from '@/contracts/windows';
import { readStickyNoteConfig, type WidgetConfig } from '@/domain/widget';
import { OPEN_PREVIEW } from '@/contracts/files';
import { useFileCenter } from '@/features/file-center';
import { previewHandler, launcherApps } from '@/app/registry';
import WindowHost from '@/app/windows/WindowHost.vue';
import { useWindowsStore } from '@/app/windows/windows';
import { BOOT_RESULT_KEY, DESKTOP_READY_KEY } from '@/contracts/boot';
import {
  WallpaperSurface,
  useWallpaperStore,
  useWallpaperScheduler,
  wallpaperError,
} from '@/features/wallpaper';
import { useWallpaperShortcut } from './shell/useWallpaperShortcut';
import { useFullscreenMenuBar } from './shell/useFullscreenMenuBar';
import {
  clearToasts,
  lockOverlays,
  confirmToast,
  dismissToast,
  dismissToastKey,
  showToast,
} from '@/shared/composables/useToast';
import { restorePopupFocus } from '@/shared/windows/popupFocus';
import { dockMetrics } from '@/domain/dock';

/**
 * 桌面外壳。
 *
 * 只负责组合：本组件管理可见区域的布局，并把 store 变更转换为所需的引擎调用。
 * 布局计算、碰撞、拖拽事务与 FLIP 位于 `engine/`，持久化位于 `stores/desktop`。
 */

const props = defineProps<{ deepLinkApp?: string }>();
const router = inject(routerKey, null);

const store = useDesktopStore();
const centerStore = useWidgetCenterStore();
const systemMenuBar = ref<InstanceType<typeof SystemMenuBar> | null>(null);
const widgetCenter = ref<InstanceType<typeof WidgetCenter> | null>(null);
const controlCenter = ref<InstanceType<typeof ControlCenter> | null>(null);
const controls = useControlCenterStore();
const systemEditing = ref(false);
const activePanel = ref<SystemPanel>();
const mainPanelOpen = computed(
  () => activePanel.value === 'widget-center' || activePanel.value === 'control-center',
);
const settings = usePreferencesStore();
const auth = useAuthStore();
const sync = useSyncStore();
const windows = useWindowsStore();
const WIDGET_GALLERY_WINDOW_ID = 'widgets';
const galleryPageIndex = ref<number>();
watch(
  () => windows.isOpen(WIDGET_GALLERY_WINDOW_ID),
  (open) => {
    // 引导和直达入口没有指定目标页，沿用打开时的桌面页。
    if (open) {
      galleryPageIndex.value ??= store.currentPage;
      galleryFeedback.value = null;
    } else galleryPageIndex.value = undefined;
  },
);
const launcherDragging = ref(false);
let suppressLauncherClick = false;
const windowHost = ref<InstanceType<typeof WindowHost> | null>(null);
const menuBarInset = ref(0);
const fullscreenMenuBar = useFullscreenMenuBar(
  () => !!windowHost.value?.trueFullscreen,
  () => !!activePanel.value,
  () => windowHost.value?.trueFullscreenWindowId,
);
const menuBarHidden = computed(
  () => !!windowHost.value?.trueFullscreen && !fullscreenMenuBar.revealed.value,
);
const wallpaperSurface = ref<InstanceType<typeof WallpaperSurface> | null>(null);
const wallpaperPaused = ref(false);
const desktopDockInset = computed(() =>
  settings.dock.dockAutoHide
    ? 0
    : (windowHost.value?.dockInset ?? dockMetrics(settings.dock.dockSize).inset),
);
const widgetWindows = ref<InstanceType<typeof WidgetWindowLayer> | null>(null);
const windowGateway: WindowGateway = {
  isOpen: windows.isOpen,
  openFeature: (...args) => windowHost.value?.openFeatureWindow(...args) ?? false,
  openWindow: (...args) => windowHost.value?.openWindow(...args),
  closeWindow: (...args) => windowHost.value?.closeWindow(...args),
  activateWindow: (id) => windowHost.value?.activateWindow(id) ?? false,
  resizeTo: (...args) => windowHost.value?.resizeTo(...args),
};
const widgetHost: WidgetHost = {
  canAddWidget: () => store.itemCount < DESKTOP_LIMITS.maxItems,
  addWidget(type, size, config) {
    store.saveSnapshot();
    return store.addWidget(type, size, config, store.currentPage);
  },
  hasCountdown: (targetDate) => hasCountdownTarget(store.flatItems, targetDate),
  updateConfig(id, config, snapshot) {
    if (snapshot) store.saveSnapshot();
    store.updateWidgetConfig(id, config);
  },
};
function deactivateWidgetCenter(element: Element) {
  if (element instanceof HTMLElement) element.inert = true;
}

function resolveWidgetHost(id: string) {
  return isCenterWidgetId(id) ? centerStore.host : widgetHost;
}

function saveWidgetConfig(id: string, config: WidgetConfig, size?: WidgetSize) {
  if (isCenterWidgetId(id)) {
    const saved = centerStore.updateConfig(id, config, true, size);
    if (!saved) showToast(t('menuBar.widgetPlacementFailed'), { kind: 'warning' });
    return saved;
  }
  store.saveSnapshot();
  store.updateItem(id, { widgetConfig: config, ...(size && { widgetSize: size }) });
  return true;
}

const t = (key: string, params?: Record<string, string | number>) => settings.t(key, params);
watch(
  () => centerStore.persistError,
  (error) => {
    if (error)
      showToast(t('menuBar.widgetSaveFailed'), { kind: 'error', key: 'widget-center-save' });
  },
);
const desktopNotes = useDesktopNotes(store, windowGateway, t);
const notesStore = useNotesStore();

// ---------------------------------------------------------------------------
// 视口
// ---------------------------------------------------------------------------

const rootRef = ref<HTMLElement | null>(null);
const dissolveLayer = ref<HTMLElement | null>(null);
const sharedDissolve = inject(ITEM_DISSOLVE, null);
const dissolve = sharedDissolve ?? useItemDissolve(dissolveLayer);
const viewport = ref({ width: 1280, height: 800 });

const metrics = computed(() => getDesktopGridMetrics(viewport.value.width, viewport.value.height));
const columns = computed(() => getGridColumns(viewport.value.width));

const gridStyle = computed(() => ({
  gridTemplateColumns: `repeat(${columns.value}, ${metrics.value.columnWidth}px)`,
  gridAutoRows: `${metrics.value.rowHeight}px`,
  gap: `${metrics.value.gap}px`,
  // `max-content` 防止固定像素轨道被挤压；父元素负责让网格居中。
  width: 'max-content',
  maxWidth: '100%',
  justifyContent: 'center',
}));

function measureViewport(): void {
  const { innerWidth: width, innerHeight: height } = window;
  if (width !== viewport.value.width || height !== viewport.value.height) {
    viewport.value = { width, height };
    cancelKeyboardDragAndRestoreFocus();
  }
  measurePageViewport();
}

// ---------------------------------------------------------------------------
// 分页视口与方向
// ---------------------------------------------------------------------------

/** 分页轴是显示偏好：两种方向共享同一份布局与当前页。 */
const direction = computed<DesktopScrollDirection>(() => settings.desktopScrollDirection);
const pageAreaRef = ref<HTMLElement | null>(null);
const pageViewportRef = ref<HTMLElement | null>(null);
const {
  pageViewport,
  pageOverflow,
  measure: measurePageViewport,
} = usePageViewport({
  area: pageViewportRef,
  currentPage: () => store.currentPage,
  layoutVersion: () => store.visiblePages,
});
/** 测量前的占位值；真实步长始终来自分页容器自身。 */
const effectivePageViewport = computed(() =>
  pageViewport.value.width > 0 && pageViewport.value.height > 0
    ? pageViewport.value
    : viewport.value,
);
const currentPageElement = () =>
  pageViewportRef.value?.querySelector<HTMLElement>(`[data-page-drop="${store.currentPage}"]`) ??
  null;

// ---------------------------------------------------------------------------
// 壁纸
// ---------------------------------------------------------------------------

const boot = inject(BOOT_RESULT_KEY);
const reportDesktopReady = inject(DESKTOP_READY_KEY, undefined);
const bootBackdrop = document.documentElement.hasAttribute('data-meowv-boot');
const wallpaper = useWallpaperStore();
watch(
  () => wallpaper.active.source,
  () => {
    wallpaperPaused.value = false;
  },
);
useWallpaperScheduler(wallpaper);
const wallpaperShortcut = useWallpaperShortcut();

function nextWallpaper(takeOver = false): void {
  if (wallpaper.loading) return;
  void wallpaper.nextWallpaper(false, takeOver).catch((error) =>
    showToast(wallpaperError(error), {
      kind: 'warning',
      key: 'wallpaper-switch',
    }),
  );
}

// favicon 地址为空时，图标降级为站点首字母。
const faviconBaseUrl = computed(() => getFaviconBaseUrl());

// ---------------------------------------------------------------------------
// 菜单、对话框、文件夹、锁屏
// ---------------------------------------------------------------------------

function focusDesktopItem(id: string): void {
  rootRef.value
    ?.querySelector<HTMLElement>(`[data-item-id="${CSS.escape(id)}"]`)
    ?.focus({ preventScroll: true });
}

const itemsById = computed(() => new Map(store.flatItems.map((item) => [item.id, item])));
const {
  openedFolderId,
  openedFolder,
  folderTrigger,
  folderOrigin,
  openFolder,
  dialog,
  duplicateItem,
  openFolderLinkDialog,
  createDesktopFolder,
  closeLinkDialog,
  submitLink,
} = useDesktopFolder({
  store,
  rootRef,
  t,
  itemsById,
  metrics,
  columns,
  startRename: (item) => startRename(item),
  focusDesktopItem,
});
const { renamingId, canRename, startRename, saveItemName, finishRename } = useDesktopRename(
  store,
  openedFolderId,
  itemsById,
  focusDesktopItem,
);
/**
 * 翻页拦截：锁屏、系统浮层、对话框、文件夹、重命名、菜单与拖拽都优先于分页。
 * 这些状态在 setup 中晚于本 hook 初始化，因此只在事件回调里读取。
 */
const swipeBlocked = () =>
  locked.value ||
  mainPanelOpen.value ||
  !!dialog.value ||
  !!openedFolderId.value ||
  !!renamingId.value ||
  !!context.value ||
  !!blankMenu.value ||
  !!windows.activeModal ||
  drag.isDragging.value ||
  drag.isKeyboardDragging.value;
const {
  trackStyle,
  pageStyle,
  goToPage,
  resetSwipe,
  onPagesPointerDown,
  onPagesPointerMove,
  onPagesPointerCancel,
  onPagesPointerLeave,
  onPagesPointerUp,
  onPagesClickCapture,
} = usePageSwipe(store, {
  direction,
  viewport: effectivePageViewport,
  blocked: swipeBlocked,
  pageScrollable: () => pageOverflow.value,
});
usePageWheel({
  area: pageAreaRef,
  direction,
  viewport: effectivePageViewport,
  blocked: swipeBlocked,
  pageElement: currentPageElement,
  currentPage: () => store.currentPage,
  totalPages: () => store.totalPages,
  goToPage,
});

/**
 * 纵向溢出页的确定性翻页入口：右侧窄触控带。
 * 页内滚动交给原生手势，这里只负责「明确想翻页」的滑动。
 */
const RAIL_SWIPE_PX = 24;
let railPointer: { pointerId: number; startY: number } | null = null;

function onRailPointerDown(event: PointerEvent): void {
  if (swipeBlocked() || !event.isPrimary || event.button !== 0) return;
  railPointer = { pointerId: event.pointerId, startY: event.clientY };
  const element = event.currentTarget as HTMLElement;
  if (typeof element.setPointerCapture === 'function') {
    try {
      element.setPointerCapture(event.pointerId);
    } catch {
      // 合成事件没有活动指针，忽略即可。
    }
  }
  event.stopPropagation();
}

function onRailPointerUp(event: PointerEvent): void {
  if (railPointer?.pointerId !== event.pointerId) return;
  const distance = event.clientY - railPointer.startY;
  railPointer = null;
  event.stopPropagation();
  if (Math.abs(distance) >= RAIL_SWIPE_PX) {
    goToPage(store.currentPage + (distance < 0 ? 1 : -1));
  }
}

function onRailPointerCancel(event: PointerEvent): void {
  if (railPointer?.pointerId === event.pointerId) railPointer = null;
}

/** 只在实际换页后播报，初始渲染保持静默。 */
const pageAnnouncement = ref('');
watch(
  () => store.currentPage,
  (page) => {
    pageAnnouncement.value = t('desktop.pageIndicator', {
      current: page + 1,
      total: store.totalPages,
    });
  },
);
const {
  galleryWidget,
  galleryFeedback,
  onWidgetAdded,
  chooseGalleryNote,
  onWidgetGrab,
  commit: commitGallery,
  galleryDragging,
} = useWidgetGallery({
  store,
  metrics,
  getDrag: () => drag,
  pageIndexForGallery: () =>
    windows.isOpen(WIDGET_GALLERY_WINDOW_ID) ? galleryPageIndex.value : undefined,
  goToPage,
  t,
  notes: desktopNotes,
});

function resolveGalleryWindow(window: WindowViewSource): WindowView | undefined {
  if (window.id !== WIDGET_GALLERY_WINDOW_ID) return undefined;
  const title = t('desktop.widgets');
  return {
    title,
    component: WidgetGalleryWindow,
    desktopApp: true,
    dock: { key: WIDGETS_APP_ID, icon: 'widgets', title, showUnpinned: true },
    hidden: galleryDragging.value,
    titleAction: {
      component: SidebarAction,
      props: {
        state: windowSidebarState('widgets'),
        t,
        controls: 'widgets-app-sidebar',
      },
    },
    titleActionStart: true,
    props: {
      t,
      language: settings.language,
      timeZone: appTimeZone.value,
      pixelSize: widgetPreviewPixelSize,
      dragging: galleryDragging.value,
      lastAdded: galleryFeedback.value,
      collapsible: true,
      appId: 'widgets',
    },
    listeners: { add: onWidgetAdded, grab: onWidgetGrab, chooseNote: chooseGalleryNote },
  };
}

function widgetPreviewPixelSize(size: WidgetSize) {
  return getWidgetPixelSize(size, metrics.value);
}

// 布局写入失败时 store 已回滚；此处把失败显示出来。
let tidyToastId: number | undefined;
function dismissTidyToast(): void {
  if (tidyToastId !== undefined) dismissToast(tidyToastId);
  tidyToastId = undefined;
}

const stopPersistFailure = store.onPersistFailure(() => {
  dismissTidyToast();
  dissolve.clear('desktop:');
  dissolve.clear('dock:');
  showToast(t('desktop.saveFailed'), { kind: 'error' });
});

const locked = ref(false);
watch(
  [locked, () => auth.userId, () => auth.isVerified, () => auth.sessionGeneration],
  cancelCameraTransfer,
  { flush: 'sync' },
);
onBeforeUnmount(cancelCameraTransfer);
const chat = useDesktopChat(boot);
watch(
  () => auth.userId,
  () => clearToasts(),
  { flush: 'sync' },
);
onBeforeUnmount(() => lockOverlays(false));
watch(
  locked,
  (value) => {
    lockOverlays(value);
    chat.setLocked(value);
  },
  { immediate: true, flush: 'sync' },
);
chat.open = () => {
  void openAppFromWidget('chat');
};
const signingOut = ref(false);
const syncing = ref(false);
const pending = computed(() => store.pendingSync || settings.preferencePending);

function openAuth(): void {
  windowGateway.openFeature?.('auth');
}

async function syncNow(): Promise<boolean> {
  if (syncing.value) return false;
  syncing.value = true;
  try {
    const userId = auth.userId;
    const profile = await auth.refreshProfile();
    if (!profile || auth.userId !== userId) return false;
    const [layout, preferences] = await Promise.all([sync.pull(), settings.pullRemote()]);
    return layout && preferences;
  } finally {
    syncing.value = false;
  }
}

async function requestSignOut(): Promise<void> {
  if (!auth.userId || auth.busy || syncing.value || signingOut.value) return;
  const userId = auth.userId;
  const message = pending.value
    ? `${t('settings.profile.signOutConfirm')}${t('settings.profile.signOutPending')}`
    : t('settings.profile.signOutConfirm');
  const confirmed = await confirmToast({
    message,
    confirmLabel: t('profile.signOut'),
    key: 'confirm:sign-out',
  });
  if (!confirmed || locked.value || auth.busy || auth.userId !== userId) return;
  signingOut.value = true;
  try {
    if (pending.value) await syncNow();
    if (auth.userId === userId && !(await auth.signOut()) && auth.lastError) {
      showToast(auth.lastError, { kind: 'error' });
    }
  } finally {
    signingOut.value = false;
  }
}
provide(SIGN_OUT_REQUEST, requestSignOut);

watch([() => auth.userId, locked], () => dismissToastKey('confirm:sign-out'));
let lockTrigger: HTMLElement | null = null;

useIdleTimer(
  () => {
    locked.value = true;
  },
  {
    // `0` 表示“永不锁定”，计时器将其表达为禁用状态。
    enabled: computed(() => !locked.value && settings.lockIdleTimeout > 0),
    timeoutMs: computed(() => settings.lockIdleTimeout * 1000),
  },
);

// ---------------------------------------------------------------------------
// 锁屏头像
// ---------------------------------------------------------------------------

/** 已登录且开关打开时才取图：游客与关闭状态不产生头像请求。 */
const { blobUrl: lockAvatarUrl } = useAvatarBlobUrl(
  () => settings.lockScreenAvatar && auth.isAuthenticated,
);

/** 全站生效时区：锁屏时钟与时间类小组件都用它；偏好为空时回落到系统时区。 */
const appTimeZone = computed(() => effectiveTimeZone(settings.timeZone));

// ---------------------------------------------------------------------------
// 拖拽
// ---------------------------------------------------------------------------

const previewLayout = shallowRef<DesktopLayout | null>(null);
const displayedFolder = computed(() => {
  const id = openedFolderId.value;
  const layout = previewLayout.value;
  return (id && layout ? findItem(layout, id) : null) ?? openedFolder.value;
});
const displayedPages = computed(() =>
  store.visiblePages.map((page, index) => previewLayout.value?.pages[index] ?? page),
);
const committedPageSlots = computed(() =>
  store.visiblePages.map((page) => resolvePageSlots(page, columns.value)),
);
const displayedPageSlots = computed(() =>
  previewLayout.value
    ? displayedPages.value.map((page) => resolvePageSlots(page, columns.value))
    : committedPageSlots.value,
);

function slotStyle(slot: GridSlot | undefined) {
  return slot
    ? {
        gridColumn: `${slot.col + 1} / span ${slot.cols}`,
        gridRow: `${slot.row + 1} / span ${slot.rows}`,
      }
    : undefined;
}

watch(itemsById, (items) => dissolve.removeRestored(items, 'desktop:'));
watch(
  [() => store.currentPage, () => store.layout, locked],
  ([page, layout, isLocked], [oldPage, oldLayout]) => {
    if (isLocked || (page !== oldPage && layout === oldLayout)) dissolve.clear('desktop:');
  },
);
let dragLayout: DesktopLayout | null = null;
const gridPlans = new Map<string, PageReflow>();
let previewGeneration = 0;
const previewDockOrder = shallowRef<string[] | null>(null);

function playPreviewFlip(
  previousLayout: DesktopLayout | null,
  previousDockOrder: string[] | null,
): void {
  const generation = ++previewGeneration;
  drag.snapshotForFlip(drag.draggingId.value ?? '');
  previewLayout.value = previousLayout;
  previewDockOrder.value = previousDockOrder;
  // Vue 的 nextTick 是微任务：执行时 DOM 已更新，FLIP 可在同一帧开始。
  // 此处再加一次 rAF 会让槽位明显比指针晚一帧。
  void nextTick(() => {
    if (generation === previewGeneration) drag.playFlip();
  });
}

function showPreview(next: DesktopLayout | null): void {
  if (previewLayout.value === next && !previewDockOrder.value) return;
  playPreviewFlip(next, null);
}

function showDockPreview(next: string[] | null): void {
  if (previewDockOrder.value === next && !previewLayout.value) return;
  playPreviewFlip(null, next);
}

/** Dock 项图标：Widget 用定义里的图标，文件夹与应用用内置图标名。 */
function dockIconOf(item: DesktopItem): AppIconName | UiIconName {
  const widget = getWidgetDefinition(item.widgetType)?.meta.icon;
  if (widget) return widget;
  if (item.type === 'folder') return 'folder';
  if (item.type === 'app') return resolveIcon(item).icon ?? 'default';
  return 'default';
}

function dockItem(id: string): DesktopItem | undefined {
  const app = getSystemApp(id);
  return app ? appShortcut(app) : itemsById.value.get(id);
}

function pinDockItem(id: string, index?: number): boolean {
  const result = store.pinToDock(id, index);
  if (result === 'full') showToast(t('desktop.dockFull'), { kind: 'warning' });
  return result === 'pinned';
}

const launcherHost: AppLauncherHost = {
  apps: launcherApps,
  interactive: canUseLauncher,
  order: () => store.appOrder,
  saveOrder: store.saveAppOrder,
  hasShortcut: (id) => itemsById.value.has(id),
  toggleShortcut(id) {
    if (!itemsById.value.has(id)) {
      withLayoutMotion(store.currentPage, () => store.addAppShortcut(id));
      return;
    }
    store.saveSnapshot();
    store.removeItem(id);
  },
  isPinned: (id) => store.dockPins.includes(id),
  togglePin(id) {
    if (store.dockPins.includes(id)) unpinDockItem(id);
    else pinDockItem(id);
  },
  dragging(active) {
    launcherDragging.value = active;
    if (!active) suppressLauncherClick = true;
  },
  drop: dropAppShortcut,
};

function onRootPointerDown(): void {
  suppressLauncherClick = false;
  drag.cancelKeyboardDrag();
}

function onRootClickCapture(event: MouseEvent): void {
  if (suppressLauncherClick && event.detail) {
    suppressLauncherClick = false;
    event.preventDefault();
    event.stopPropagation();
    return;
  }
  // 拖拽结束时浏览器会补发一次尾随 click。必须在根节点捕获阶段吞掉，
  // 否则组件内部带 click.stop 的控件（如摄像头卡片的打开预览）会抢在宿主抑制之前执行。
  if (drag.consumeClickSuppression()) {
    event.preventDefault();
    event.stopPropagation();
  }
}

function canUseLauncher(): boolean {
  return !locked.value && !windows.activeModal && !dialog.value && !openedFolderId.value;
}

function dropAppShortcut(
  id: string,
  x: number,
  y: number,
  commit: boolean,
): 'desktop' | 'dock' | undefined {
  if (!canUseLauncher()) return;
  const hit = document.elementFromPoint(x, y);
  if (!hit || !rootRef.value?.contains(hit) || hit.closest('[inert]')) return;
  const tray = hit.closest('[data-dock-tray]');
  if (tray) {
    if (commit && !store.dockPins.includes(id)) {
      const keys = [...tray.querySelectorAll<HTMLElement>('[data-dock-pinned]')];
      const next = keys.find((key) => {
        const rect = key.getBoundingClientRect();
        return x < rect.left + rect.width / 2;
      });
      const nextIndex = next?.dataset.dockItem ? store.dockPins.indexOf(next.dataset.dockItem) : -1;
      if (!pinDockItem(id, nextIndex < 0 ? undefined : nextIndex)) return;
    }
    return 'dock';
  }
  const page = hit.closest<HTMLElement>('[data-page-drop]');
  const pageIndex = Number(page?.dataset.pageDrop);
  if (!page || pageIndex !== store.currentPage) return;
  if (commit && !itemsById.value.has(id)) {
    const grid = page.querySelector('[data-drag-grid]')?.getBoundingClientRect();
    const { columnWidth, rowHeight, gap } = metrics.value;
    let position: DesktopPosition | undefined;
    if (grid && x >= grid.left && x < grid.right && y >= grid.top) {
      const col = Math.floor((x - grid.left) / (columnWidth + gap));
      const row = Math.floor((y - grid.top) / (rowHeight + gap));
      const slots = committedPageSlots.value[pageIndex];
      const occupied =
        slots &&
        [...slots.values()].some(
          (slot) =>
            col >= slot.col &&
            col < slot.col + slot.cols &&
            row >= slot.row &&
            row < slot.row + slot.rows,
        );
      if (!occupied && col < columns.value && row <= DESKTOP_LIMITS.maxGridRow)
        position = { col, row };
    }
    withLayoutMotion(pageIndex, () => store.addAppShortcut(id, pageIndex, position));
  }
  return 'desktop';
}

const dockPins = computed<DockPin[]>(() =>
  (previewDockOrder.value ?? store.dockPins).flatMap((id) => {
    const item = dockItem(id);
    if (!item) return [];
    const links = folderCoverLinks(item);
    const side = compactFolderSide(links.length);
    return [
      {
        key: id,
        title: desktopItemTitle(item, t),
        icon: dockIconOf(item),
        site: item.type === 'link' ? item : undefined,
        folderCover:
          item.type === 'folder' ? { side, items: links.slice(0, side * side) } : undefined,
      },
    ];
  }),
);
const dockDropIndex = computed(() => {
  const id = drag.targetId.value;
  return id?.startsWith(DOCK_DROP_PREFIX) ? Number(id.slice(DOCK_DROP_PREFIX.length)) : undefined;
});

function reflowAt(
  id: string,
  pageIndex: number,
  position: DesktopPosition,
): PageReflow | undefined {
  const slots = committedPageSlots.value[pageIndex];
  if (!dragLayout || dragLayout !== store.desktopLayout || !slots?.has(id)) return undefined;
  const key = `${columns.value}:${pageIndex}:${id}:${position.col}:${position.row}`;
  const cached = gridPlans.get(key);
  if (cached) return cached;
  const plan = planPageReflow(dragLayout, pageIndex, id, position, columns.value, slots);
  if (gridPlans.size >= 16) gridPlans.delete(gridPlans.keys().next().value!);
  gridPlans.set(key, plan);
  return plan;
}

function reflowAtItem(id: string, pageIndex: number, targetId: string): PageReflow | undefined {
  const position = committedPageSlots.value[pageIndex]?.get(targetId);
  return position ? reflowAt(id, pageIndex, position) : undefined;
}

/** 一页实际能放下的行数：拖放落点不能超出可视范围，否则用户看不到目标位置。 */
const visibleGridRows = computed(() => {
  const { rowHeight, gap } = metrics.value;
  // 网格容器有 `pt-2`（8px）顶部留白。
  const available = effectivePageViewport.value.height - 8;
  return Math.max(1, Math.floor((available + gap) / (rowHeight + gap)));
});

/** 越过半格后再多走一小段才切换，避免指针在格线附近来回触发。 */
function snapGridCoordinate(value: number, previous: number): number {
  return Math.abs(value - previous) <= 0.6 ? previous : Math.round(value);
}

/** 分页边缘热区：指针停在距有效视口边缘 32px 内即排队切页。 */
const PAGE_EDGE_ZONE_PX = 32;

function pageEdgeStep(point: { x: number; y: number }): -1 | 0 | 1 {
  const element = pageViewportRef.value;
  if (!element) return 0;
  const rect = element.getBoundingClientRect();
  if (point.x < rect.left || point.x > rect.right || point.y < rect.top || point.y > rect.bottom)
    return 0;
  // 窗口、浮层、菜单栏与 Dock 上的指针不属于分页边缘。
  const hit = document.elementFromPoint(point.x, point.y);
  if (
    hit?.closest(
      '[data-window-host], [data-folder-panel], [role="menu"], [data-dock-tray], [data-system-menu-bar]',
    )
  )
    return 0;

  const hasPrevious = store.currentPage > 0;
  const hasNext = store.currentPage < store.totalPages - 1;
  if (direction.value === 'horizontal') {
    if (hasPrevious && point.x <= rect.left + PAGE_EDGE_ZONE_PX) return -1;
    if (hasNext && point.x >= rect.right - PAGE_EDGE_ZONE_PX) return 1;
    return 0;
  }
  if (hasPrevious && point.y <= rect.top + PAGE_EDGE_ZONE_PX) return -1;
  if (hasNext && point.y >= rect.bottom - PAGE_EDGE_ZONE_PX) return 1;
  return 0;
}

const drag = useDesktopDrag({
  root: rootRef,
  lookupType: (id) => dockItem(id)?.type ?? null,
  lookupItem: (id) => dockItem(id) ?? null,
  onStart: () => {
    dragLayout = store.desktopLayout;
    gridPlans.clear();
  },
  isCurrent: () => dragLayout === store.desktopLayout,
  findGridDrop: (id, pageIndex, origin, point, draggedRect, sourceRect, previous) => {
    const fromGallery = id === GALLERY_WIDGET_ID;
    const item = fromGallery ? galleryWidget.value : itemsById.value.get(id);
    if (!item || (!fromGallery && (point.x < 0 || point.x >= origin.width))) return null;
    const { columnWidth, rowHeight, gap } = metrics.value;
    const columnPitch = columnWidth + gap;
    const rowPitch = rowHeight + gap;
    const span = itemSpan(item);
    const source = locateItem(store.layout, id);

    // 从组件库拖入或跨页时，目标页没有源项槽位。
    if (dragLayout && (fromGallery || (source && source.pageIndex !== pageIndex))) {
      if (fromGallery && !store.canAddToPage(pageIndex)) return null;
      const col = Math.max(
        0,
        Math.min(columns.value - span.cols, Math.round(draggedRect.left / columnPitch)),
      );
      // 落点限制在本页可见行数内，避免把组件拖到屏幕之外。
      const maxRow = Math.max(0, visibleGridRows.value - span.rows);
      const row = Math.max(0, Math.min(maxRow, Math.round(draggedRect.top / rowPitch)));
      const position = { col, row };
      const key = `x:${columns.value}:${pageIndex}:${id}:${col}:${row}`;
      let plan = gridPlans.get(key);
      if (!plan) {
        plan = source
          ? planCrossPagePlacement(
              dragLayout,
              item,
              source.pageIndex,
              pageIndex,
              position,
              columns.value,
            )
          : planPageInsertion(dragLayout, item, pageIndex, position, columns.value);
        if (!plan) return null;
        if (gridPlans.size >= 16) gridPlans.delete(gridPlans.keys().next().value!);
        gridPlans.set(key, plan);
      }
      return {
        pageIndex,
        position,
        plan,
        rect: {
          left: col * columnPitch,
          top: row * rowPitch,
          width: span.cols * columnPitch - gap,
          height: span.rows * rowPitch - gap,
        },
      };
    }

    const slots = committedPageSlots.value[pageIndex];
    const current = slots?.get(id);
    if (!slots || !current || !sourceRect) return null;
    const last =
      previous?.plan.columns === columns.value && previous.pageIndex === pageIndex
        ? previous.position
        : current;
    const col = current.col + (draggedRect.left - sourceRect.left) / columnPitch;
    const row = current.row + (draggedRect.top - sourceRect.top) / rowPitch;
    // 下界保留原位（历史布局可能已超出可视行数），上界不允许继续往屏幕外拖。
    const maxRow = Math.max(current.row, visibleGridRows.value - current.rows);
    const position = {
      col: Math.max(0, Math.min(columns.value - current.cols, snapGridCoordinate(col, last.col))),
      row: Math.max(0, Math.min(maxRow, snapGridCoordinate(row, last.row))),
    };
    if (samePosition(current, position)) return null;
    const plan = reflowAt(id, pageIndex, position);
    if (!plan) return null;
    // 完全对齐的同尺寸交换和空位直接预演；跨过半个卡片时先不触发连锁让位。
    const moved = plan.result.valid ? plan.result.movedIds : [];
    const peerId = moved.length === 2 ? moved.find((other) => other !== id) : undefined;
    const peer = peerId && slots.get(peerId);
    const swap =
      peer &&
      peer.cols === current.cols &&
      peer.rows === current.rows &&
      samePosition(peer, position);
    return {
      pageIndex,
      position,
      plan,
      deferPreview: item.type === 'widget' && moved.length > 1 && !swap,
      rect: {
        left: position.col * columnPitch,
        top: position.row * rowPitch,
        width: current.cols * columnPitch - gap,
        height: current.rows * rowPitch - gap,
      },
    };
  },
  dockEnabled: (subject) =>
    !locked.value &&
    !dialog.value &&
    !openedFolder.value &&
    !windows.activeModal &&
    subject.id !== GALLERY_WIDGET_ID &&
    (subject.container === 'page' || subject.container === 'dock'),
  dockSlotIds: () => store.dockPins,
  onPreview: (subject, targetId, plan) => {
    if (plan) {
      showPreview(applyPageSlots(plan));
      return;
    }
    if (subject.id === GALLERY_WIDGET_ID) {
      showPreview(null);
      return;
    }
    const dockOrder = dockPreviewPins(
      store.dockPins,
      subject.id,
      store.dockPins.includes(subject.id),
      targetId,
    );
    if (dockOrder) {
      showDockPreview(dockOrder);
      return;
    }
    const source = locateItem(store.layout, subject.id);
    const target = targetId ? locateItem(store.layout, targetId) : null;
    if (
      !target ||
      !source ||
      !targetId ||
      source.pageIndex !== target.pageIndex ||
      source.parentFolderId !== target.parentFolderId ||
      subject.id === targetId
    ) {
      showPreview(null);
      return;
    }
    const folderId = source.parentFolderId;
    if (!folderId) {
      const keyboardPlan = reflowAtItem(subject.id, source.pageIndex, targetId);
      showPreview(keyboardPlan?.result.valid ? applyPageSlots(keyboardPlan) : null);
      return;
    }
    const layout = {
      pages: store.desktopLayout.pages.map((page, index) =>
        index === source.pageIndex
          ? reorderInsideFolderList(page, folderId, subject.id, targetId)
          : page,
      ),
    };
    showPreview(layout);
  },
  onFinish: () => {
    galleryWidget.value = null;
    dragLayout = null;
    gridPlans.clear();
    previewGeneration++;
    previewLayout.value = null;
    previewDockOrder.value = null;
    void nextTick(() => drag.playFlip());
  },
  pageIndex: () => store.currentPage,
  totalPages: () => store.totalPages,
  direction: () => direction.value,
  pageEdgeStep,
  onPageEdge: (step) => {
    const next = store.currentPage + step;
    if (next < 0 || next >= store.totalPages) return;
    goToPage(next);
    // 轨道动画中也要按新页重新命中：清掉旧页快照后下一帧再算落点。
    void nextTick(() => drag.refreshAfterPageChange());
  },
  onPageRestore: (pageIndex) => goToPage(pageIndex),
  onCommit: (subject, target) => {
    if (subject.id === GALLERY_WIDGET_ID) {
      return (
        target.kind === 'place' && target.plan.columns === columns.value && commitGallery(target)
      );
    }
    const previous = store.layout;
    const folder = openedFolder.value;

    switch (target.kind) {
      case 'reorder':
        if (subject.container === 'folder' && folder) {
          store.reorderInsideFolder(folder.id, subject.id, target.targetId);
        } else {
          const source = locateItem(store.layout, subject.id);
          const destination = locateItem(store.layout, target.targetId);
          if (source && destination && source.pageIndex === destination.pageIndex) {
            const plan = reflowAtItem(subject.id, source.pageIndex, target.targetId);
            return !!plan && store.applyReflow(plan, 'reorder');
          }
          store.reorder(subject.id, target.targetId, columns.value);
        }
        break;
      case 'place': {
        if (target.plan.columns !== columns.value) return false;
        // 跨页计划基于临时布局，`applyReflow` 的 identity 校验会拒绝，改用原子落位。
        if (target.plan.layout !== dragLayout) {
          if (!target.position) return false;
          if (
            !store.moveToPageAtPosition(
              subject.id,
              target.plan.pageIndex,
              target.position,
              columns.value,
            )
          )
            return false;
          const destination = store.layout.pages.findIndex((page) =>
            page.some((item) => item.id === subject.id),
          );
          if (destination >= 0 && destination !== store.currentPage) goToPage(destination);
          void nextTick(() => drag.playFlip());
          return true;
        }
        return store.applyReflow(target.plan);
      }
      case 'into-folder':
        store.moveToFolder(subject.id, target.targetId);
        break;
      case 'merge-folder':
        if (store.canCreateFolderByMerge) {
          store.mergeToNewFolder(subject.id, target.targetId);
        } else {
          showToast(t('desktop.mergeFolderFull'), { kind: 'warning' });
        }
        break;
      case 'to-page': {
        if (subject.container === 'page' && target.pageIndex === store.currentPage) break;
        store.moveToPage(subject.id, target.pageIndex);
        const destination = store.layout.pages.findIndex((page) =>
          page.some((item) => item.id === subject.id),
        );
        if (destination >= 0 && store.layout !== previous) goToPage(destination);
        break;
      }
      case 'pin-to-dock':
        return pinDockItem(subject.id, target.index);
      case 'dock-app-to-desktop':
        if (dropAppShortcut(subject.id, target.point.x, target.point.y, true) !== 'desktop')
          return false;
        if (subject.id !== APPS_APP_ID) unpinDockItem(subject.id);
        return;
      case 'unpin-from-dock':
        unpinDockItem(subject.id);
        return;
      case 'folder-out':
        if (folder) store.moveOutOfFolder(subject.id, folder.id, store.currentPage);
        break;
    }

    if (store.layout === previous) return target.kind === 'none' ? undefined : false;
    store.saveSnapshot(previous);
    void nextTick(() => drag.playFlip());
  },
});

const gridDropStyle = computed(() => {
  const rect = drag.gridDrop.value?.rect;
  return rect
    ? {
        left: `${rect.left}px`,
        top: `${rect.top}px`,
        width: `${rect.width}px`,
        height: `${rect.height}px`,
      }
    : undefined;
});

const { keyboardDropTargetId, keyboardTargetTitle, cancelKeyboardDragAndRestoreFocus } =
  useDesktopKeyboard({
    store,
    drag,
    rootRef,
    itemsById,
    openedFolderId,
    t,
    goToPage,
    canRename,
    startRename,
    focusDesktopItem,
    direction: () => direction.value,
    blocked: () =>
      sync.dialogOpen ||
      mainPanelOpen.value ||
      locked.value ||
      !!dialog.value ||
      !!renamingId.value ||
      !!windows.activeModal ||
      !!context.value ||
      !!blankMenu.value,
  });

watch(
  locked,
  (isLocked) => {
    if (isLocked) {
      const focused = document.activeElement;
      lockTrigger =
        focused instanceof HTMLElement && rootRef.value?.contains(focused) ? focused : null;
      resetSwipe();
      drag.cancelPointerDrag();
      drag.cancelKeyboardDrag();
      return;
    }
    const trigger = lockTrigger;
    lockTrigger = null;
    void nextTick(() => {
      if (locked.value) return;
      const target = trigger?.isConnected && !trigger.closest('[inert]') ? trigger : rootRef.value;
      target?.focus({ preventScroll: true });
    });
  },
  { flush: 'sync' },
);

watch(
  () => store.desktopLayout,
  (layout) => {
    if (!drag.isDragging.value || dragLayout === layout) return;
    if (drag.isKeyboardDragging.value) cancelKeyboardDragAndRestoreFocus();
    else drag.cancelPointerDrag();
  },
  { flush: 'post' },
);

function onItemPointerDown(
  event: PointerEvent,
  item: DesktopItem,
  container: DragSubject['container'],
): void {
  if (renamingId.value || drag.isKeyboardDragging.value) return;
  layoutFlip.cancelRunning();
  drag.onPointerDown(event, item, container);
}

// ---------------------------------------------------------------------------
// 激活
// ---------------------------------------------------------------------------

function openExternal(url: string): void {
  if (settings.linkOpenMode === 'same-tab') {
    window.location.href = url;
    return;
  }
  window.open(url, '_blank', 'noopener,noreferrer');
}

/** 点击组件会打开设置；在此之前先抑制拖拽尾随点击。 */
function openWidget(item: DesktopItem): void {
  if (item.widgetType === 'stickyNote') {
    void desktopNotes.open(item);
    return;
  }
  widgetWindows.value?.openWidgetDetail(item);
}

/** 地址栏直达：与点击应用入口一样按窗口注册表打开，已打开时激活现有窗口。 */
function openDeepLinkApp(windowId?: string): void {
  if (!windowId || locked.value) return;
  if (!windowGateway.openFeature?.(windowId)) return;
  // 打开后把地址还原为桌面根路径，不刷新也不追加历史记录。
  if (router && router.currentRoute.value.path !== '/') void router.replace('/');
}

watch(
  () => props.deepLinkApp,
  (windowId) => openDeepLinkApp(windowId),
);

/** 小组件里的“打开应用”：先收起系统面板，再按窗口注册表打开。 */
async function openAppFromWidget(windowId: string, payload?: string) {
  activePanel.value = undefined;
  await nextTick();
  if (locked.value) return;
  windowGateway.openFeature?.(windowId, payload);
}

function openAppFromDesktopWidget(windowId: string, payload?: string): void {
  if (drag.consumeClickSuppression()) return;
  void openAppFromWidget(windowId, payload);
}

async function openCenterWidget(item: DesktopItem) {
  activePanel.value = undefined;
  await nextTick();
  if (locked.value || !centerStore.findItem(item.id)) return;
  if (item.widgetType === 'stickyNote') {
    const config = readStickyNoteConfig(item.widgetConfig, item.widgetSize);
    if (config?.mode === 'single') openNoteWindow(windowGateway, config.noteId, item.id);
  } else widgetWindows.value?.openWidgetDetail(item);
}

function addCenterNoteWidget(id: string) {
  const added = centerStore.addWidget('stickyNote', 'medium', {
    widgetType: 'stickyNote',
    mode: 'single',
    noteId: id,
  });
  showToast(t(added ? 'menuBar.noteWidgetAdded' : 'menuBar.widgetPlacementFailed'), {
    kind: added ? 'success' : 'warning',
  });
  return Boolean(added);
}

function activateWidget(item: DesktopItem): void {
  if (drag.consumeClickSuppression()) return;
  openWidget(item);
}

function unpinDockItem(id: string): void {
  const wasPinned = store.dockPins.includes(id);
  const button = rootRef.value?.querySelector<HTMLElement>(
    `[data-dock-pinned][data-dock-item="${CSS.escape(id)}"]`,
  );
  // 取消固定后，正在运行的窗口图标仍会留在程序坞。
  const target =
    button && !button.hasAttribute('data-dock-window')
      ? (button.querySelector<HTMLElement>('[data-dock-visual]') ?? button)
      : undefined;
  const snapshot = wasPinned ? dissolve.capture(target, undefined, 'icon') : undefined;
  store.unpinFromDock(id);
  if (wasPinned && !store.dockPins.includes(id)) {
    dissolve.playCaptured(`dock:${id}`, snapshot);
    const isLink = itemsById.value.get(id)?.type === 'link';
    if (isLink) {
      const sourcePage = locateItem(store.layout, id)?.pageIndex;
      if (sourcePage !== undefined && sourcePage !== store.currentPage) goToPage(sourcePage);
    }
  }
}

watch(
  () => store.dockPins,
  (pins) => {
    for (const id of pins) dissolve.remove(`dock:${id}`);
  },
);

function startDockDrag(id: string, event: PointerEvent): void {
  const item = dockItem(id);
  if (!item || !store.dockPins.includes(id) || drag.isKeyboardDragging.value) return;
  const icon = (event.currentTarget as HTMLElement | null)?.querySelector<HTMLElement>(
    '[data-dock-visual]',
  );
  const size = icon?.getBoundingClientRect().width || settings.dock.dockSize;
  drag.onPointerDown(event, item, 'dock', { width: size, height: size });
}

function activateDockPin(id: string, trigger: HTMLElement): void {
  const item = dockItem(id);
  if (item) activate(item, trigger);
}

function blankDesktopClick(event: MouseEvent): void {
  const target = event.target;
  // A window can replace the clicked content before the event reaches the desktop.
  const insideControl = event
    .composedPath()
    .some(
      (node) =>
        node instanceof Element &&
        node.matches(
          '[data-item-id], [data-window-host], [data-stage-rail], [data-window-dock], [data-system-menu-bar], [data-lock-screen], [role="menu"], button, input, textarea, a, [contenteditable]',
        ),
    );
  if (
    !(target instanceof Element) ||
    locked.value ||
    dialog.value ||
    openedFolder.value ||
    windows.activeModal ||
    context.value ||
    blankMenu.value ||
    drag.isDragging.value ||
    drag.isKeyboardDragging.value ||
    renamingId.value ||
    insideControl
  ) {
    wallpaperShortcut(event, 0);
    return;
  }
  if (drag.consumeClickSuppression()) {
    wallpaperShortcut(event, 0);
    return;
  }
  const shortcut = wallpaper.state.config.desktop.app.preferences.shortcut.clickCount;
  if (wallpaperShortcut(event, shortcut)) nextWallpaper(true);
  windowHost.value?.minimizeDesktopWindows();
}

function activate(item: DesktopItem, trigger?: HTMLElement): void {
  if (drag.consumeClickSuppression()) return;

  if (item.type === 'folder') {
    openFolder(item, trigger);
    return;
  }

  if (item.type === 'widget') {
    openWidget(item);
    return;
  }

  if (item.type === 'app') {
    if (item.id === WIDGETS_APP_ID) {
      openCreationDialog('add-widget', store.currentPage);
      return;
    }
    const app = getSystemApp(item.id);
    if (app && windowGateway.openFeature?.(app.windowId)) return;
    showToast(`${item.title}: ${t('desktop.appPending')}`);
    return;
  }

  if (item.url) openExternal(item.url);
}

// ---------------------------------------------------------------------------
// 右键菜单
// ---------------------------------------------------------------------------

const layoutFlip = new FlipManager({ durationMs: 260, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });

function layoutElements(pageIndex: number): Map<string, HTMLElement> {
  const grid = rootRef.value?.querySelector(`[data-page-drop="${pageIndex}"] [data-drag-grid]`);
  const elements = new Map<string, HTMLElement>();
  grid?.querySelectorAll<HTMLElement>('[data-item-id]').forEach((element) => {
    const id = element.dataset.itemId;
    if (id) elements.set(id, element.closest<HTMLElement>('[data-folder-icon-root]') ?? element);
  });
  return elements;
}

function withLayoutMotion(pageIndex: number, update: () => boolean): boolean {
  layoutFlip.cancelRunning();
  layoutFlip.snapshot(
    [...layoutElements(pageIndex)].map(([id, tile]) => [
      id,
      toFlipRect(tile.getBoundingClientRect()),
    ]),
  );
  if (!update()) {
    layoutFlip.clear();
    return false;
  }
  void nextTick(() => {
    const elements = layoutElements(pageIndex);
    layoutFlip.play((id) => (store.currentPage === pageIndex ? (elements.get(id) ?? null) : null));
  });
  return true;
}

function undoLayout(): void {
  if (drag.isDragging.value) return;
  if (withLayoutMotion(store.currentPage, () => store.rollback())) dismissTidyToast();
}

function tidyLayout(): void {
  if (drag.isDragging.value) return;
  const pageIndex = store.currentPage;
  try {
    const changed = withLayoutMotion(pageIndex, () => store.tidyLayout(pageIndex, columns.value));
    tidyToastId = showToast(t(changed ? 'desktop.tidyChanged' : 'desktop.tidyUnchanged'), {
      key: 'desktop-tidy-layout',
      kind: changed ? 'success' : 'info',
    });
  } catch {
    layoutFlip.clear();
  }
}

function openCreationDialog(mode: 'add-link' | 'add-widget', pageIndex: number): void {
  if (mode === 'add-widget') {
    galleryPageIndex.value = pageIndex;

    windowGateway.openFeature?.(WIDGET_GALLERY_WINDOW_ID);
    return;
  }
  duplicateItem.value = null;
  dialog.value = { mode, pageIndex };
}

const {
  context,
  blankMenu,
  ITEM_MENU,
  BLANK_MENU,
  onItemContext,
  onContextKeydown,
  onRootContextMenu,
  handleItemMenu,
  handleBlankMenu,
} = useDesktopMenu({
  store,
  rootRef,
  itemsById,
  openedFolderId,
  locked,
  t,
  dissolve,
  blocked: () =>
    mainPanelOpen.value || drag.isDragging.value || !!dialog.value || !!windows.activeModal,
  canRename,
  startRename,
  openFolderLinkDialog,
  createDesktopFolder,
  tidyLayout,
  undoLayout,
  openWidgetConfig: (item) => widgetWindows.value?.openWidgetConfig(item),
  openFeatureWindow: (id) => windowHost.value?.openFeatureWindow(id),
  openLinkEdit: (item) => {
    duplicateItem.value = null;
    dialog.value = { mode: 'edit-link', item };
  },
  openCreationDialog,
});

const fileEditing = computed(
  () =>
    !!renamingId.value ||
    galleryDragging.value ||
    windows.visible.some((instance) => instance.id.startsWith('widget-config:')),
);
const files = useFileCenter({
  preview: previewHandler(),
  storage: boot?.scopeStorage.value ?? null,
  windows: windowGateway,
  instances: () => windows.instances,
  t,
  interactive: () =>
    !locked.value &&
    !signingOut.value &&
    !syncing.value &&
    (!activePanel.value || activePanel.value === 'files') &&
    !windows.activeModal &&
    !dialog.value &&
    !openedFolderId.value &&
    !fileEditing.value &&
    !systemEditing.value &&
    !launcherDragging.value &&
    !windowHost.value?.stageDragging &&
    !drag.isDragging.value &&
    !drag.isKeyboardDragging.value &&
    !context.value &&
    !blankMenu.value,
});
provide(OPEN_PREVIEW, files.openPreview);
watch(() => auth.userId, files.dispose, { flush: 'sync' });

watch(mainPanelOpen, (open) => {
  if (open) {
    context.value = null;
    blankMenu.value = null;
    resetSpaceLock();
  }
});

const controlRuntime = useControlRuntime({
  get dynamicWallpaper() {
    return !!wallpaperSurface.value?.hasVideo;
  },
  get wallpaperPaused() {
    return wallpaperPaused.value;
  },
  get wallpaperLoading() {
    return wallpaper.loading;
  },
  toggleWallpaper: () => {
    wallpaperPaused.value = !wallpaperPaused.value;
  },
  nextWallpaper: () => nextWallpaper(true),
  lock: () => {
    systemMenuBar.value?.close(true);
    locked.value = true;
  },
  openApp: async (id) => {
    systemMenuBar.value?.close(true);
    await nextTick();
    if (!locked.value) windowGateway.openFeature?.(id);
  },
});

watch(
  activePanel,
  () => {
    systemEditing.value = false;
  },
  { flush: 'sync' },
);

watch(
  [locked, () => auth.userId],
  () => {
    activePanel.value = undefined;
  },
  { flush: 'sync' },
);

watch(
  () => windows.activeModal,
  (modal) => {
    if (!modal) return;
    context.value = null;
    blankMenu.value = null;
  },
);

const starterGuide = useDesktopStarterGuide(
  () => {
    if (
      !boot?.scopeReady.value ||
      boot.storageError.value ||
      auth.userId ||
      store.hasRestoredLayout
    )
      return null;
    return boot.scopeStorage.value;
  },
  windows,
  () => {
    tour.earn('practice');
    showToast(t('desktop.starter.complete'), {
      kind: 'success',
      key: 'starter-guide',
      duration: 5000,
    });
  },
);
const tour = useGuide(
  () => (boot?.scopeReady.value && !boot.storageError.value ? boot.scopeStorage.value : null),
  windows,
  windowGateway,
  t,
  starterGuide.replay,
  () =>
    void files.openPreview(
      new File([t('guide.sampleText')], 'MeowvOS.md', { type: 'text/markdown' }),
    ),
  () => locked.value || !!starterGuide.visibleStep.value,
);
provide(guideKey, tour);
provide(addGuideWidget, async ({ type, size, config }) => {
  const page = store.currentPage;
  const storage = boot?.scopeStorage.value;
  const place = (value: WidgetConfig) => {
    if (storage !== boot?.scopeStorage.value || page !== store.currentPage || locked.value)
      return false;
    if (!store.canAddToPage(page)) {
      showToast(t('widget.gallery.full'), { kind: 'warning' });
      return false;
    }
    const before = store.layout;
    if (!store.addWidget(type, size, value, page)) {
      showToast(t('desktop.saveFailed'), { kind: 'error' });
      return false;
    }
    store.saveSnapshot(before);
    const added = store.layout;
    showToast(t('guide.added'), {
      kind: 'success',
      key: 'guide-widget',
      action: {
        label: t('guide.undo'),
        run: () => {
          if (storage === boot?.scopeStorage.value && store.layout === added) undoLayout();
          else showToast(t('guide.noUndo'), { kind: 'warning' });
        },
      },
    });
    return true;
  };
  if (type === 'stickyNote') return desktopNotes.createInWidget(place);
  return !!config && place(config);
});
function showGuide() {
  starterGuide.dismiss();
  tour.browse();
}
function startTour() {
  starterGuide.dismiss();
  tour.start();
}
watch(
  () => tour.front.value,
  (id) => {
    if (id === 'guide') {
      starterGuide.dismiss();
      tour.pause();
    }
  },
);
const guideBlocked = computed(() =>
  Boolean(
    locked.value ||
    activePanel.value ||
    windows.activeModal ||
    dialog.value ||
    openedFolderId.value ||
    renamingId.value ||
    drag.isDragging.value ||
    drag.isKeyboardDragging.value ||
    launcherDragging.value ||
    windowHost.value?.stageDragging ||
    context.value ||
    blankMenu.value,
  ),
);
const showGuideOverlay = computed(
  () =>
    !guideBlocked.value &&
    tour.ready.value &&
    (tour.running.value ||
      (starterGuide.welcome.value && !tour.front.value && store.currentPage === 0)),
);
const guideStep = computed(() => {
  if (guideBlocked.value || (!starterGuide.replaying.value && store.currentPage !== 0)) return;
  return starterGuide.visibleStep.value;
});

function dismissStarterGuide(): void {
  starterGuide.dismiss();
  const active = rootRef.value?.querySelector<HTMLElement>('[data-desktop-starter-guide]');
  if (!active?.contains(document.activeElement)) return;
  const frame = windows.visible.at(-1);
  const target =
    frame &&
    rootRef.value?.querySelector<HTMLElement>(
      `[data-window-id="${CSS.escape(frame.id)}"]:not([inert])`,
    );
  restorePopupFocus(target ?? rootRef.value);
}

function canCloseFolder(): boolean {
  return (
    !dialog.value &&
    !context.value &&
    !blankMenu.value &&
    !windows.activeModal &&
    !locked.value &&
    !drag.isDragging.value &&
    !drag.consumeClickSuppression()
  );
}

// ---------------------------------------------------------------------------
// 长按空格锁屏
// ---------------------------------------------------------------------------

const spaceLockPhase = ref<SpaceLockPhase>('idle');
let spaceLockHoldTimer: ReturnType<typeof setTimeout> | undefined;
let spaceLockPhaseTimer: ReturnType<typeof setTimeout> | undefined;

function clearSpaceLockTimers(): void {
  if (spaceLockHoldTimer) clearTimeout(spaceLockHoldTimer);
  if (spaceLockPhaseTimer) clearTimeout(spaceLockPhaseTimer);
  spaceLockHoldTimer = undefined;
  spaceLockPhaseTimer = undefined;
}

/** 收起提示并清空计时：失焦、卸载和锁定之后都走这里。 */
function resetSpaceLock(): void {
  clearSpaceLockTimers();
  spaceLockPhase.value = 'idle';
}

/** 到达阈值：进度条停在满格，锁屏在完成态可见之后才盖上。 */
function commitSpaceLock(): void {
  spaceLockHoldTimer = undefined;
  spaceLockPhase.value = 'complete';
  spaceLockPhaseTimer = setTimeout(() => {
    spaceLockPhaseTimer = undefined;
    spaceLockPhase.value = 'idle';
    if (!locked.value) locked.value = true;
  }, SPACE_LOCK_CONFIRM_MS);
}

/** 未达阈值松开：进度回退到 0 再消失，明确「这次没有锁」。 */
function settleSpaceLock(): void {
  if (spaceLockHoldTimer) clearTimeout(spaceLockHoldTimer);
  spaceLockHoldTimer = undefined;
  if (spaceLockPhase.value !== 'holding') return;
  spaceLockPhase.value = 'settling';
  spaceLockPhaseTimer = setTimeout(() => {
    spaceLockPhaseTimer = undefined;
    spaceLockPhase.value = 'idle';
  }, SPACE_LOCK_SETTLE_MS);
}

function onSpaceLockKeydown(event: KeyboardEvent): void {
  if (
    event.code !== 'Space' ||
    event.repeat ||
    event.defaultPrevented ||
    event.isComposing ||
    event.metaKey ||
    event.ctrlKey ||
    event.altKey ||
    event.shiftKey
  )
    return;
  if (
    !settings.holdSpaceToLock ||
    settings.lockIdleTimeout <= 0 ||
    locked.value ||
    spaceLockPhase.value === 'complete' ||
    dialog.value ||
    context.value ||
    blankMenu.value ||
    windows.activeModal
  )
    return;
  const target = event.target;
  if (
    target instanceof Element &&
    target.closest(
      'input, textarea, select, [contenteditable], [role="textbox"], [data-ignore-space-lock]',
    )
  )
    return;
  clearSpaceLockTimers();
  if (
    !(target instanceof Element) ||
    !target.closest('button, a, [role="button"], [role="menuitem"]')
  )
    event.preventDefault();
  spaceLockPhase.value = 'holding';
  spaceLockHoldTimer = setTimeout(commitSpaceLock, SPACE_LOCK_HOLD_MS);
}

function onSpaceLockKeyup(event: KeyboardEvent): void {
  if (event.code !== 'Space') return;
  if (spaceLockPhase.value === 'complete') {
    // 已到阈值：锁定照常发生，这次 keyup 不再交给页面其他部分。
    event.preventDefault();
    event.stopPropagation();
    return;
  }
  settleSpaceLock();
}

function onSpaceLockBlur(): void {
  resetSpaceLock();
}

// 空闲计时器或菜单先一步锁定桌面时，提示没有理由继续留着。
watch(locked, (value) => {
  if (value) void notesStore.flush();
  if (value) resetSpaceLock();
});

// ---------------------------------------------------------------------------
// 生命周期
// ---------------------------------------------------------------------------

onMounted(() => {
  measureViewport();
  fullscreenMenuBar.start();
  openDeepLinkApp(props.deepLinkApp);
  window.addEventListener('resize', measureViewport);
  window.addEventListener('keydown', onSpaceLockKeydown);
  window.addEventListener('keyup', onSpaceLockKeyup);
  window.addEventListener('blur', onSpaceLockBlur);
  if (reportDesktopReady) {
    void nextTick(() => reportDesktopReady(wallpaperSurface.value?.waitForVisualReady));
  }
});

onBeforeUnmount(() => {
  fullscreenMenuBar.stop();
  window.removeEventListener('resize', measureViewport);
  window.removeEventListener('keydown', onSpaceLockKeydown);
  window.removeEventListener('keyup', onSpaceLockKeyup);
  window.removeEventListener('blur', onSpaceLockBlur);
  resetSpaceLock();
  layoutFlip.clear();
  stopPersistFailure();
  windows.closeAll(boot && !boot.scopeReady.value ? 'settings' : undefined);
});
</script>

<template>
  <div
    ref="rootRef"
    class="relative h-full w-full select-none overflow-hidden"
    data-desktop-root
    :data-scroll-direction="direction"
    :data-system-editing="systemEditing ? activePanel : undefined"
    :data-boot-performance="wallpaper.active.effects.playback === 'performance' ? '' : undefined"
    :style="{ '--desktop-dock-inset': `${desktopDockInset}px` }"
    tabindex="-1"
    :data-drag-settling="drag.settling.value ? 'true' : undefined"
    @pointerdown.capture="onRootPointerDown"
    @dragover="files.drop($event)"
    @drop="files.drop($event)"
    @contextmenu="onRootContextMenu"
    @keydown="onContextKeydown"
    @click.capture="onRootClickCapture"
    @click="blankDesktopClick"
  >
    <WallpaperSurface
      ref="wallpaperSurface"
      :paused="!locked && wallpaperPaused"
      :contrast-strip-height="locked || windowHost?.trueFullscreen ? 0 : menuBarInset"
      :class="locked ? 'z-[650]' : '-z-10'"
      :profile="locked ? wallpaper.lockScreen : wallpaper.active"
      :scope="wallpaper.storage"
      :scope-version="wallpaper.scopeVersion"
      :covered="!locked && !systemEditing && windowHost?.desktopCovered"
      :boot-backdrop="bootBackdrop"
      :defer-initial-color="bootBackdrop && !locked && wallpaper.waitingForDailyDefault"
      @availability="(value) => (wallpaper.unavailable = !value)"
    />
    <div id="meowv-os-system-overlays" />
    <SystemMenuBar
      ref="systemMenuBar"
      v-model="activePanel"
      :files="files.actions"
      :files-disabled="fileEditing"
      :chat-unread="chat.unread"
      :layout-sync-deferred="sync.deferred"
      @review-layout="sync.review()"
      @chat="chat.open()"
      :handle-widget-escape="() => widgetCenter?.escape() ?? false"
      @focus-widgets="widgetCenter?.focus()"
      :foreground="wallpaperSurface?.menuBarForeground"
      :ink-poster="wallpaperSurface?.menuBarPoster"
      :app-name="windowHost?.activeApp && t(windowHost.activeApp.titleKey)"
      :app-commands="windowHost?.activeCommands"
      :time-zone="appTimeZone"
      :locked="locked"
      :hidden="menuBarHidden"
      :blocked="
        (showGuideOverlay && starterGuide.welcome.value) ||
        sync.dialogOpen ||
        !canUseLauncher() ||
        signingOut ||
        syncing ||
        drag.isDragging.value ||
        drag.isKeyboardDragging.value ||
        launcherDragging ||
        !!windowHost?.stageDragging
      "
      :control-runtime="controlRuntime"
      :editing-controls="systemEditing && activePanel === 'control-center'"
      :handle-control-escape="() => controlCenter?.escape() ?? false"
      :suppress-control-click="(event) => controlCenter?.suppressClick(event) ?? false"
      @pin-pointer="(event, id) => controlCenter?.pinPointer(event, id)"
      @inset="menuBarInset = $event"
      @open="windowGateway.openFeature?.($event)"
      @lock="locked = true"
      @login="openAuth"
      @logout="requestSignOut"
      @guide="showGuide"
    />
    <Teleport defer to="#meowv-os-system-overlays">
      <Transition name="control-center-panel" :duration="{ enter: 220, leave: 160 }">
        <ControlCenter
          v-if="activePanel === 'control-center' && !locked"
          ref="controlCenter"
          v-model:editing="systemEditing"
          :runtime="controlRuntime"
          :inset="menuBarInset"
          @close="systemMenuBar?.close(true)"
        />
      </Transition>
      <Transition
        name="widget-center-panel"
        :duration="{ enter: 220, leave: 180 }"
        @before-leave="deactivateWidgetCenter"
      >
        <WidgetCenter
          v-if="activePanel === 'widget-center' && !locked"
          ref="widgetCenter"
          v-model:editing="systemEditing"
          :desktop-metrics="metrics"
          :width="viewport.width"
          :inset="menuBarInset"
          :language="settings.language"
          :time-zone="appTimeZone"
          :t="t"
          @close="systemMenuBar?.close(true)"
          @open="openCenterWidget"
          @open-url="openExternal"
          @open-app="openAppFromWidget"
        />
      </Transition>
    </Teleport>
    <div
      v-show="!locked"
      class="absolute inset-0"
      :inert="locked || windows.activeModal || mainPanelOpen ? true : undefined"
      data-desktop-content
    >
      <div
        v-if="!sharedDissolve"
        ref="dissolveLayer"
        class="pointer-events-none absolute inset-0 z-[220] overflow-hidden"
        aria-hidden="true"
      />

      <!-- 页面 -->
      <div
        ref="pageAreaRef"
        class="desktop-pages-area absolute inset-x-0 bottom-0 top-0 touch-pan-y overflow-hidden pb-14 md:pb-9"
        @pointerdown="onPagesPointerDown"
        @pointermove="onPagesPointerMove"
        @pointerup="onPagesPointerUp"
        @pointerleave="onPagesPointerLeave"
        @pointercancel="onPagesPointerCancel"
        @lostpointercapture.self="onPagesPointerCancel"
        @click.capture="onPagesClickCapture"
      >
        <div ref="pageViewportRef" class="desktop-page-viewport">
          <div class="desktop-pages-track" :style="trackStyle">
            <section
              v-for="(page, pageIndex) in displayedPages"
              :key="pageIndex"
              class="desktop-page no-scrollbar"
              :style="{ ...pageStyle, paddingInline: `${metrics.sideInset}px` }"
              :data-page-drop="pageIndex"
              :data-page-overflow="
                pageOverflow && pageIndex === store.currentPage ? 'true' : undefined
              "
              :inert="pageIndex !== store.currentPage ? true : undefined"
            >
              <div class="flex w-full flex-col items-center pt-2">
                <div class="relative grid w-full" :style="gridStyle" data-drag-grid>
                  <div
                    v-if="drag.gridDrop.value?.pageIndex === pageIndex"
                    class="desktop-grid-drop pointer-events-none absolute rounded-[var(--radius-icon)]"
                    :class="{ 'desktop-grid-drop-invalid': !drag.gridDrop.value.plan.result.valid }"
                    :style="gridDropStyle"
                    data-grid-drop
                    aria-hidden="true"
                  />
                  <template v-for="item in page" :key="item.id">
                    <div
                      v-if="item.id === GALLERY_WIDGET_ID"
                      class="pointer-events-none rounded-[var(--radius-widget)] border border-dashed border-transparent bg-[var(--meowv-os-selected)]"
                      :style="slotStyle(displayedPageSlots[pageIndex]?.get(item.id))"
                      data-gallery-drop-slot
                      aria-hidden="true"
                    />
                    <DesktopWidgetTile
                      v-else-if="item.type === 'widget'"
                      data-boot-layer="widget"
                      :item="item"
                      :style="slotStyle(displayedPageSlots[pageIndex]?.get(item.id))"
                      :is-dragging="drag.draggingId.value === item.id"
                      :is-drop-target="keyboardDropTargetId === item.id"
                      tabindex="0"
                      @pointerdown="onItemPointerDown($event, item, 'page')"
                      @context="onItemContext($event)"
                      data-ignore-space-lock
                      aria-keyshortcuts="Enter Space Shift+Space"
                      @keydown.space.self.exact.stop.prevent="
                        !$event.repeat && !drag.isKeyboardDragging.value && activateWidget(item)
                      "
                      @keydown.enter.self="!drag.isKeyboardDragging.value && activateWidget(item)"
                      @click="activateWidget(item)"
                    >
                      <WidgetRenderer
                        v-if="
                          item.widgetType !== 'camera' ||
                          (!locked && pageIndex === store.currentPage)
                        "
                        :item="item"
                        :language="settings.language"
                        :time-zone="appTimeZone"
                        :t="t"
                        @open-detail="activateWidget"
                        @note-action="
                          (item) => !drag.consumeClickSuppression() && desktopNotes.action(item)
                        "
                        @open-url="openExternal"
                        @open-app="openAppFromDesktopWidget"
                      />
                    </DesktopWidgetTile>
                    <DesktopIcon
                      v-else
                      data-boot-layer="icon"
                      :item="item"
                      :style="slotStyle(displayedPageSlots[pageIndex]?.get(item.id))"
                      :renaming="renamingId === item.id"
                      :favicon-base-url="faviconBaseUrl"
                      :is-dragging="drag.draggingId.value === item.id"
                      :is-drop-target="keyboardDropTargetId === item.id"
                      :is-folder-drop-target="
                        item.type === 'folder' && drag.mergeTargetId.value === item.id
                      "
                      :suppress-preview-click="drag.consumeClickSuppression"
                      @pointerdown="onItemPointerDown($event, item, 'page')"
                      @activate="activate"
                      @rename="(title, restore) => finishRename(item.id, title, restore)"
                      @context="onItemContext($event)"
                    />
                  </template>
                </div>
              </div>
            </section>
          </div>
        </div>
      </div>

      <DesktopStarterGuide
        v-if="guideStep"
        :t="t"
        :step="guideStep"
        @dismiss="dismissStarterGuide"
      />

      <!-- 翻页箭头：横向左右、纵向上下，仅桌面端显示 -->
      <div
        data-page-arrow="prev"
        class="desktop-page-arrow pointer-events-none absolute inset-y-0 left-0 hidden w-[48px] items-center md:flex"
      >
        <button
          v-show="store.currentPage > 0"
          type="button"
          class="meowv-os-control-glow pointer-events-auto ml-1 flex h-10 w-10 items-center justify-center rounded-full border border-transparent bg-[var(--glass-bg)] text-[var(--text)] opacity-0 backdrop-blur-md transition-opacity hover:bg-[var(--meowv-os-raised)] hover:opacity-100 focus-visible:opacity-100"
          :aria-label="t('desktop.previousPage')"
          @click="goToPage(store.currentPage - 1)"
        >
          <UiIcon :name="direction === 'horizontal' ? 'chevron-left' : 'chevron-up'" :size="16" />
        </button>
      </div>
      <div
        data-page-arrow="next"
        class="desktop-page-arrow pointer-events-none absolute inset-y-0 right-0 hidden w-[48px] items-center md:flex"
      >
        <button
          v-show="store.currentPage < store.totalPages - 1"
          type="button"
          class="meowv-os-control-glow pointer-events-auto ml-1 flex h-10 w-10 items-center justify-center rounded-full border border-transparent bg-[var(--glass-bg)] text-[var(--text)] opacity-0 backdrop-blur-md transition-opacity hover:bg-[var(--meowv-os-raised)] hover:opacity-100 focus-visible:opacity-100"
          :aria-label="t('desktop.nextPage')"
          @click="goToPage(store.currentPage + 1)"
        >
          <UiIcon
            :name="direction === 'horizontal' ? 'chevron-right' : 'chevron-down'"
            :size="16"
          />
        </button>
      </div>

      <!-- 分页圆点随 Dock 的出现让出底部空间；纵向时改为右侧垂直排列。 -->
      <div
        data-boot-layer="pagination"
        class="desktop-page-controls pointer-events-none absolute inset-x-0 bottom-2 z-20 flex items-center justify-center md:bottom-2.5"
      >
        <div
          class="desktop-page-dots relative flex"
          :style="{ '--desktop-page-index': store.currentPage }"
        >
          <button
            v-for="(_page, index) in store.visiblePages"
            :key="index"
            type="button"
            class="desktop-page-dot-button pointer-events-auto flex h-6 w-6 items-center justify-center rounded-full"
            :aria-label="
              t('desktop.pageIndicator', { current: index + 1, total: store.totalPages })
            "
            :aria-current="index === store.currentPage"
            :data-page-target="index"
            @click="!drag.consumeClickSuppression() && goToPage(index)"
          >
            <span class="pointer-events-none size-1.5 rounded-full bg-[var(--glass-bg)]" />
          </button>
          <span
            class="desktop-page-dot-current absolute rounded-full bg-[var(--meowv-os-accent)]"
            aria-hidden="true"
          />
        </div>
      </div>

      <!-- 纵向模式的窄触控带：溢出页也能确定地翻页，不依赖原生滚动接管。 -->
      <div
        v-if="direction === 'vertical'"
        class="desktop-page-touch-rail"
        aria-hidden="true"
        @pointerdown="onRailPointerDown"
        @pointerup="onRailPointerUp"
        @pointercancel="onRailPointerCancel"
        @lostpointercapture="onRailPointerCancel"
        @click.stop
      />
      <div class="sr-only" aria-live="polite" data-page-announcement>{{ pageAnnouncement }}</div>

      <!-- 使用同一层叠上下文，让主菜单和子菜单都显示在普通窗口上方。 -->
      <div v-if="context || blankMenu" class="pointer-events-none fixed inset-0 z-[260]">
        <ContextMenu
          v-if="context"
          :key="`item-${context.x}-${context.y}`"
          :x="context.x"
          :y="context.y"
          :entries="ITEM_MENU"
          :return-target="context.trigger"
          @select="handleItemMenu"
          @close="context = null"
        />
        <ContextMenu
          v-if="blankMenu"
          :key="`blank-${blankMenu.x}-${blankMenu.y}`"
          :x="blankMenu.x"
          :y="blankMenu.y"
          :min-width="200"
          :entries="BLANK_MENU"
          :return-target="blankMenu.trigger"
          @select="handleBlankMenu"
          @close="blankMenu = null"
        />
      </div>

      <!-- 文件夹浮层 -->
      <DesktopFolderModal
        v-if="displayedFolder"
        :key="displayedFolder.id"
        :favicon-base-url="faviconBaseUrl"
        :suppress-preview-click="drag.consumeClickSuppression"
        :folder="displayedFolder"
        :trigger="folderTrigger"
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

      <DesktopLinkDialog
        v-if="dialog"
        :key="dialog.mode"
        :item="dialog.mode === 'edit-link' ? dialog.item : undefined"
        :favicon-base-url="faviconBaseUrl"
        :t="t"
        :duplicate="duplicateItem"
        @submit="submitLink"
        @clear-error="duplicateItem = null"
        @cancel="closeLinkDialog()"
      />
    </div>

    <!-- 浮动窗口 -->
    <WidgetWindowLayer
      ref="widgetWindows"
      v-slot="{ resolveWindow }"
      :windows="windowGateway"
      :host="widgetHost"
      :language="settings.language"
      :time-zone="appTimeZone"
      :t="t"
      :find-item="(id) => (isCenterWidgetId(id) ? centerStore.findItem(id) : itemsById.get(id))"
      :host-for-source="resolveWidgetHost"
      :item-title="(item) => desktopItemTitle(item, t)"
      :save-config="saveWidgetConfig"
    >
      <WindowHost
        ref="windowHost"
        :t="t"
        :resolve-window="
          (window) =>
            desktopNotes.resolve(window) ?? resolveGalleryWindow(window) ?? resolveWindow(window)
        "
        :add-note-widget="desktopNotes.add"
        :add-center-note-widget="addCenterNoteWidget"
        :inert="mainPanelOpen || undefined"
        :window-files="files.forWindow"
        :app-launcher="launcherHost"
        :dock-pins="dockPins"
        :dock-drop-index="dockDropIndex"
        :dock-dragging-key="drag.draggingId.value"
        :dock-favicon-base-url="faviconBaseUrl"
        :suppress-dock-click="drag.consumeClickSuppression"
        @activate-pin="activateDockPin"
        @unpin="unpinDockItem"
        @drag-pin="startDockDrag"
        :suspended="locked"
        :stage-enabled="settings.stageManager"
        :menu-bar-inset="menuBarInset"
        :dock-preferences="settings.dock"
        :dock-magnification-preview="settings.previewingDockMagnification"
        :dock-interaction="
          drag.isDragging.value ||
          drag.isKeyboardDragging.value ||
          launcherDragging ||
          guideStep === 'apps' ||
          guideStep === 'restore'
        "
        :stage-auto-hide="settings.stageAutoHide"
        :dock-disabled="!!dialog || !!openedFolder"
      />
    </WidgetWindowLayer>
    <GuideOverlay
      v-if="showGuideOverlay"
      :t="t"
      :welcome="starterGuide.welcome.value"
      @dismiss="dismissStarterGuide"
      @start="startTour"
      @browse="showGuide"
    />

    <Teleport to="body">
      <div
        v-if="!locked && controls.brightness < 100"
        class="page-dimmer"
        aria-hidden="true"
        :style="{ opacity: 1 - controls.brightness / 100 }"
      />
    </Teleport>

    <!-- 锁屏 -->
    <LockScreen
      v-if="locked"
      shared-wallpaper
      :language="settings.language"
      :unlock-label="t('lockScreen.unlock')"
      :avatar-url="lockAvatarUrl"
      :name="settings.lockScreenName ? settings.displayName : null"
      :time-zone="appTimeZone"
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
          preview
          class="!h-full !w-full"
          :class="
            galleryDragging ? 'outline-2 -outline-offset-2 outline-[var(--meowv-os-accent)]' : ''
          "
        >
          <div v-if="drag.widgetSnapshot.value" :ref="drag.bindWidgetSnapshot" class="contents" />
          <WidgetRenderer
            v-else
            :item="drag.draggingItem.value"
            :language="settings.language"
            :time-zone="appTimeZone"
            :t="t"
            :preview="drag.draggingItem.value.id === GALLERY_WIDGET_ID"
          />
        </DesktopWidgetTile>
        <DesktopIcon
          v-else
          :item="drag.draggingItem.value"
          :favicon-base-url="faviconBaseUrl"
          :is-merge-armed="Boolean(drag.mergeTargetId.value)"
          preview
          class="!h-full !w-full"
        />
      </div>
    </div>

    <!-- 键盘拖拽提示 -->
    <div
      v-if="drag.isKeyboardDragging.value"
      class="meowv-os-glass-surface pointer-events-none fixed left-1/2 top-14 z-[600] -translate-x-1/2 rounded-full border px-4 py-2 text-(length:--text-caption-size) text-[var(--text-secondary)] md:top-16"
      role="status"
    >
      {{ t('desktop.keyboardDragHint') }}
      <span v-if="keyboardTargetTitle" class="ml-2 text-[var(--meowv-os-accent)]">{{
        t('desktop.keyboardDragTarget', { title: keyboardTargetTitle })
      }}</span>
    </div>

    <!-- 长按空格锁屏：屏幕中央的圆环跟随按住时长，满圈之后才盖上锁屏 -->
    <SpaceLockHint v-if="spaceLockPhase !== 'idle'" :phase="spaceLockPhase" />
  </div>
</template>

<style>
.page-dimmer {
  position: fixed;
  inset: 0;
  z-index: var(--system-layer-dialog);
  pointer-events: none;
  background: black;
}
[data-desktop-root] > :is([data-desktop-content], [data-window-host]) {
  transition: opacity 200ms var(--system-overlay-ease);
}
[data-desktop-root][data-system-editing] > :is([data-desktop-content], [data-window-host]) {
  opacity: 0;
  pointer-events: none;
  transition-duration: 180ms;
}
@media (prefers-reduced-motion: reduce) {
  [data-desktop-root] > :is([data-desktop-content], [data-window-host]) {
    transition: none;
  }
}
</style>
