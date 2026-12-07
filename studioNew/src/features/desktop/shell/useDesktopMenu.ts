import { computed, ref, type Ref } from 'vue';
import type { Translate } from '@/i18n';
import type { DesktopItem } from '@/domain/desktop';
import type { CalendarVariant } from '@/domain/widget';
import { isSystemApp } from '@/domain/systemApps';
import { getWidgetDefinition } from '@/features/widgets';
import type { useDesktopStore } from '../stores/desktop';
import type { useItemDissolve } from '@/shared/composables/useItemDissolve';
import { buildWidgetSizeMenu, widgetSizeFromMenuId } from '../items/widgetSizeMenu';
import { canEditItem } from '../items/canEditItem';
import type { MenuEntry } from '@/shared/ui/contextMenu';

interface ContextState {
  x: number;
  y: number;
  item?: DesktopItem;
  trigger?: HTMLElement;
}

interface DesktopMenuOptions {
  store: ReturnType<typeof useDesktopStore>;
  rootRef: Ref<HTMLElement | null>;
  itemsById: Readonly<Ref<Map<string, DesktopItem>>>;
  openedFolderId: Ref<string | null>;
  locked: Ref<boolean>;
  t: Translate;
  dissolve: ReturnType<typeof useItemDissolve>;
  blocked: () => boolean;
  canRename: (item: DesktopItem) => boolean;
  startRename: (item: DesktopItem) => void;
  openWidgetConfig: (item: DesktopItem) => void;
  openLinkEdit: (item: DesktopItem) => void;
  openCreationDialog: (mode: 'add-link' | 'add-widget', pageIndex: number) => void;
  openFolderLinkDialog: () => void;
  openFeatureWindow: (id: string) => void;
  createDesktopFolder: (state: { x: number; y: number; pageIndex: number }) => void;
  tidyLayout: () => void;
  undoLayout: () => void;
}

const calendarVariants = ['date', 'month'] as const;

function isMediumCalendar(item: DesktopItem): boolean {
  return (
    item.type === 'widget' &&
    item.widgetType === 'calendar' &&
    (item.widgetSize ?? 'medium') === 'medium'
  );
}

function calendarVariant(item: DesktopItem): CalendarVariant {
  return item.widgetConfig?.widgetType === 'calendar' && item.widgetConfig.variant === 'date'
    ? 'date'
    : 'month';
}

function canEditFromMenu(item: DesktopItem): boolean {
  if (item.type === 'link') return canEditItem(item);
  return (
    item.type === 'widget' &&
    getWidgetDefinition(item.widgetType)?.interaction?.contextMenuEdit !== false &&
    canEditItem(item)
  );
}

export function useDesktopMenu({
  store,
  rootRef,
  itemsById,
  openedFolderId,
  locked,
  t,
  dissolve,
  blocked,
  canRename,
  startRename,
  openWidgetConfig,
  openLinkEdit,
  openCreationDialog,
  openFolderLinkDialog,
  openFeatureWindow,
  createDesktopFolder,
  tidyLayout,
  undoLayout,
}: DesktopMenuOptions) {
  const context = ref<ContextState | null>(null);

  const ITEM_MENU = computed<MenuEntry[]>(() => {
    const state = context.value;
    if (!state?.item) return [];

    const item = state.item;
    const entries: MenuEntry[] = [];

    if (canRename(item)) {
      entries.push({
        id: 'rename',
        label: t('desktop.rename'),
        icon: 'rename',
      });
    }
    if (canEditFromMenu(item)) {
      entries.push({
        id: 'edit',
        label: t(item.type === 'widget' ? 'widget.editWidget' : 'desktop.editLink'),
        icon: 'edit',
      });
    }

    entries.push(...buildWidgetSizeMenu(item, t));
    if (isMediumCalendar(item)) {
      entries.push({
        id: 'calendar-variant',
        label: t('widget.calendar.variant'),
        children: calendarVariants.map((variant) => ({
          id: `calendar-variant:${variant}`,
          label: t(`widget.calendar.variant.${variant}`),
          checked: calendarVariant(item) === variant,
        })),
      });
    }

    if (isSystemApp(item)) {
      if (!store.dockPins.includes(item.id)) entries.push({ id: 'pin-to-dock', label: t('desktop.pinApp'), icon: 'pin' });
    }

    const itemPageIndex = store.layout.pages.findIndex((page) =>
      page.some((entry) => entry.id === item.id),
    );
    const destinations = store.visiblePages.flatMap((_page, index) =>
      index === itemPageIndex || !store.canMoveToPage(index)
        ? []
        : [{ id: `page:${index}`, label: t('desktop.moveToPageNumber', { page: index + 1 }) }],
    );
    if (destinations.length) {
      entries.push({
        id: 'pages',
        label: t('desktop.moveToPage'),
        divider: true,
        icon: 'pages',
        children: destinations,
      });
    }

    if (isSystemApp(item) || item.type !== 'app') {
      entries.push({
        id: 'delete',
        label:
          item.type === 'app' ? t('desktop.removeAppShortcut') : item.type === 'widget'
            ? t(item.widgetType === 'stickyNote' ? 'notes.widgetDelete' : 'widget.deleteWidget')
            : item.type === 'folder'
              ? t('desktop.deleteFolder')
              : t('desktop.deleteLink'),
        danger: true,
        divider: true,
        icon: 'delete',
      });
    }

    return entries;
  });

  const blankMenu = ref<{ x: number; y: number; pageIndex: number; trigger?: HTMLElement } | null>(
    null,
  );

  const BLANK_MENU = computed<MenuEntry[]>(() => {
    const addLink: MenuEntry = {
      id: 'add-link',
      label: t('desktop.addLink'),
      icon: 'link-add',
    };
    if (openedFolderId.value) return [addLink];
    const entries: MenuEntry[] = [
      addLink,
      {
        id: 'new-folder',
        label: t('desktop.newFolder'),
        icon: 'folder-add',
      },
      {
        id: 'add-widget',
        label: t('desktop.widgets'),
        appIcon: 'widgets',
      },
      {
        id: 'apps',
        label: t('desktop.apps'),
        appIcon: 'apps',
        divider: true,
      },
      {
        id: 'tidy',
        label: t('desktop.tidyLayout'),
        icon: 'layout-grid',
      },
      {
        id: 'wallpaper',
        label: t('wallpaper.title'),
        appIcon: 'wallpapers',
        divider: true,
      },
      {
        id: 'settings',
        label: t('desktop.settings'),
        appIcon: 'settings',
      },
      {
        id: 'lock',
        label: t('desktop.lock'),
        divider: true,
        icon: 'lock',
      },
    ];

    if (store.canRollback) {
      entries.push({
        id: 'undo',
        label: t('desktop.undo'),
        divider: true,
        icon: 'undo',
      });
    }

    return entries;
  });

  function onItemContext(payload: {
    item: DesktopItem;
    x: number;
    y: number;
    trigger?: HTMLElement;
  }): void {
    if (blocked()) return;
    blankMenu.value = null;
    const trigger =
      payload.trigger ??
      rootRef.value?.querySelector<HTMLElement>(
        `[data-item-id="${CSS.escape(payload.item.id)}"]`,
      ) ??
      undefined;
    context.value = { ...payload, trigger };
  }

  function onContextKeydown(event: KeyboardEvent): void {
    if (
      event.defaultPrevented ||
      event.isComposing ||
      blocked() ||
      locked.value ||
      (event.key !== 'ContextMenu' && !(event.shiftKey && event.key === 'F10'))
    )
      return;
    const trigger = event.target;
    if (
      !(trigger instanceof HTMLElement) ||
      trigger.closest(
        '[role="menu"], [data-window-dock], [data-studio-modal], input, textarea, [contenteditable="true"]',
      ) ||
      Boolean(trigger.closest('[data-folder-dropout]')) !== Boolean(openedFolderId.value)
    )
      return;
    const itemElement = trigger.closest<HTMLElement>('[data-item-id]');
    const item = itemElement?.dataset.itemId && itemsById.value.get(itemElement.dataset.itemId);
    const box = (itemElement ?? trigger).getBoundingClientRect();
    const anchor = { x: box.left + Math.min(24, box.width / 2), y: box.bottom, trigger };

    if (item) {
      event.preventDefault();
      onItemContext({ ...anchor, item });
    } else if (trigger === rootRef.value || trigger.matches('[data-folder-dropout]')) {
      event.preventDefault();
      context.value = null;
      blankMenu.value = { ...anchor, pageIndex: store.currentPage };
    }
  }

  /**
   * 整个桌面共用一个右键菜单处理器。
   *
   * 只监听页面区域会让顶部条、网格外边距、角落控件和分页圆点成为盲区。
   * 图标会阻止冒泡并打开自己的菜单，因此到达根节点的右键必然发生在空白处。
   * 自带遮罩的浮层（文件夹、锁屏、浮动窗口）被排除；
   * 文本框的原生菜单由全局处理器屏蔽，这里只避免弹出桌面菜单。
   */
  function onRootContextMenu(event: MouseEvent): void {
    const target = event.target instanceof Element ? event.target : null;
    if (
      target?.closest(
        '[data-window-frame]:not([data-window-id="folder"]), input, textarea, [contenteditable="true"]',
      )
    )
      return;

    event.preventDefault();
    const insideFolder = Boolean(target?.closest('[data-folder-panel]'));
    if (
      target?.closest('[role="menu"], [data-item-id], [data-lock-screen]') ||
      blocked() ||
      Boolean(openedFolderId.value) !== insideFolder ||
      locked.value
    )
      return;

    if (!rootRef.value?.contains(document.activeElement))
      rootRef.value?.focus({ preventScroll: true });
    const pageIndex = Number(target?.closest<HTMLElement>('[data-page-drop]')?.dataset.pageDrop);
    context.value = null;
    blankMenu.value = {
      x: event.clientX,
      y: event.clientY,
      pageIndex: Number.isInteger(pageIndex) ? pageIndex : store.currentPage,
    };
  }

  function handleItemMenu(id: string): void {
    const state = context.value;
    context.value = null;
    if (!state?.item) return;

    const item = state.item;

    if (id === 'pin-to-dock') {
      if (isSystemApp(item)) store.pinToDock(item.id);
      return;
    }
    if (id === 'rename') {
      startRename(item);
      return;
    }
    if (id === 'edit') {
      if (!canEditFromMenu(item)) return;
      if (item.type === 'widget') {
        openWidgetConfig(item);
        return;
      }
      if (item.type === 'link') {
        openLinkEdit(item);
      }
      return;
    }
    // 尺寸切换即时生效：先存快照以支持撤销，再用 updateItem 走统一清洗与持久化。
    if (id.startsWith('size:')) {
      const current = itemsById.value.get(item.id);
      if (!current) return;
      const resetFolder = id === 'size:reset' && current.type === 'folder';
      const size = widgetSizeFromMenuId(id, current) ?? undefined;
      const currentSize = current.widgetSize ?? (current.type === 'widget' ? 'medium' : undefined);
      if ((!resetFolder && !size) || size === currentSize) return;
      store.saveSnapshot();
      store.updateItem(current.id, { widgetSize: size });
      return;
    }
    if (id.startsWith('calendar-variant:')) {
      const current = itemsById.value.get(item.id);
      const variant = calendarVariants.find((value) => id === `calendar-variant:${value}`);
      if (
        !current ||
        !variant ||
        !isMediumCalendar(current) ||
        calendarVariant(current) === variant
      )
        return;
      store.saveSnapshot();
      store.updateWidgetConfig(current.id, { widgetType: 'calendar', variant });
      return;
    }
    if (id.startsWith('page:')) {
      const pageIndex = Number.parseInt(id.slice(5), 10);
      if (Number.isFinite(pageIndex)) store.moveToPage(item.id, pageIndex);
      return;
    }
    if (id === 'delete') {
      const current = itemsById.value.get(item.id);
      if (!current || (current.type === 'app' && !isSystemApp(current))) return;
      const element = rootRef.value?.querySelector<HTMLElement>(
        `[data-item-id="${CSS.escape(item.id)}"]`,
      );
      const tile =
        current.type === 'widget'
          ? element
          : element?.querySelector<HTMLElement>('[data-icon-tile]');
      const color = current.iconColor;
      const snapshot =
        tile && !tile.closest('[inert], [data-drag-preview]')
          ? dissolve.capture(tile, color, current.type === 'link' ? 'icon' : 'tile')
          : undefined;
      store.saveSnapshot();
      store.removeItem(item.id);
      dissolve.playCaptured(`desktop:${item.id}`, snapshot);
      if (openedFolderId.value === item.id) openedFolderId.value = null;
    }
  }

  function handleBlankMenu(id: string): void {
    const state = blankMenu.value;
    blankMenu.value = null;
    if (!state) return;

    if (id === 'add-link' && openedFolderId.value) {
      openFolderLinkDialog();
      return;
    }
    if (id === 'new-folder') {
      createDesktopFolder(state);
      return;
    }
    if (id === 'add-link' || id === 'add-widget') {
      openCreationDialog(id, state.pageIndex);
      return;
    }
    if (id === 'tidy') {
      tidyLayout();
      return;
    }
    if (id === 'undo') {
      undoLayout();
      return;
    }
    if (id === 'lock') {
      locked.value = true;
      return;
    }
    if (id === 'apps' || id === 'settings' || id === 'wallpaper') {
      openFeatureWindow(id);
    }
  }

  return {
    context,
    blankMenu,
    ITEM_MENU,
    BLANK_MENU,
    onItemContext,
    onContextKeydown,
    onRootContextMenu,
    handleItemMenu,
    handleBlankMenu,
  };
}
