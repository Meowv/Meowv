import { computed, ref, type Ref } from 'vue';
import type { Translate } from '@/i18n';
import type { DesktopItem } from '@/domain/desktop';
import { requestConfirm } from '@/shared/composables/useConfirm';
import { showToast } from '@/shared/composables/useToast';
import { fallbackColor } from '@/shared/site-icons/icons';
import type { useDesktopStore } from '../stores/desktop';
import type { useItemDissolve } from '@/shared/composables/useItemDissolve';
import { walk } from '../engine/layoutEngine';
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

  const pencilIcon = ['M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z'];

  const ITEM_MENU = computed<MenuEntry[]>(() => {
    const state = context.value;
    if (!state?.item) return [];

    const item = state.item;
    const entries: MenuEntry[] = [];

    if (canRename(item)) {
      entries.push({
        id: 'rename',
        label: t('desktop.rename'),
        icon: pencilIcon,
      });
    }
    if ((item.type === 'link' || item.type === 'widget') && canEditItem(item)) {
      entries.push({
        id: 'edit',
        label: t(item.type === 'widget' ? 'widget.editWidget' : 'desktop.editLink'),
        icon: item.type === 'widget' ? pencilIcon : ['M4 7h16M4 12h16M4 17h16'],
      });
    }

    entries.push(...buildWidgetSizeMenu(item, t));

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
        icon: ['M3 4h18v16H3z', 'M8 4v16'],
        children: destinations,
      });
    }

    if (item.type !== 'app') {
      entries.push({
        id: 'delete',
        label:
          item.type === 'widget'
            ? t('widget.deleteWidget')
            : item.type === 'folder'
              ? t('desktop.deleteFolder')
              : t('desktop.deleteItem'),
        danger: true,
        divider: true,
        icon: ['M3 6h18', 'M19 6v14H5V6', 'M8 6V3h8v3'],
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
      icon: ['M12 5v14', 'M5 12h14'],
    };
    if (openedFolderId.value) return [addLink];
    const entries: MenuEntry[] = [
      addLink,
      {
        id: 'new-folder',
        label: t('desktop.newFolder'),
        icon: ['M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z'],
      },
      {
        id: 'add-widget',
        label: t('desktop.addWidget'),
        icon: ['M3 3h7v7H3z', 'M14 3h7v7h-7z', 'M3 14h7v7H3z', 'M14 14h7v7h-7z'],
      },
      {
        id: 'tidy',
        label: t('desktop.tidyLayout'),
        divider: true,
        icon: ['M4 7h16', 'M4 12h16', 'M4 17h16'],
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
      {
        id: 'lock',
        label: t('desktop.lock'),
        icon: ['M5 11h14v10H5z', 'M8 11V7a4 4 0 0 1 8 0v4'],
      },
    ];

    if (store.canRollback) {
      entries.push({
        id: 'undo',
        label: t('desktop.undo'),
        divider: true,
        icon: ['M9 7 4 12l5 5', 'M4 12h9a7 7 0 1 1-2 5'],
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
   * 文本框保留原生菜单，保证粘贴可用。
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

  async function handleItemMenu(id: string): Promise<void> {
    const state = context.value;
    context.value = null;
    if (!state?.item) return;

    const item = state.item;

    if (id === 'rename') {
      startRename(item);
      return;
    }
    if (id === 'edit') {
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
    if (id.startsWith('page:')) {
      const pageIndex = Number.parseInt(id.slice(5), 10);
      if (Number.isFinite(pageIndex)) store.moveToPage(item.id, pageIndex);
      return;
    }
    if (id === 'delete') {
      const folderItemIds = new Set(
        item.type === 'folder' ? Array.from(walk(item.children ?? []), ({ id }) => id) : [],
      );
      const label = t(item.type === 'folder' ? 'desktop.deleteFolder' : 'desktop.deleteItem');
      // 删除前走应用内确认，避免浏览器原生弹窗破坏桌面体验。
      const confirmed = await requestConfirm({
        title: label,
        message: folderItemIds.size
          ? t('desktop.deleteFolderWithItems', { title: item.title, count: folderItemIds.size })
          : t('desktop.deleteConfirm', { title: item.title }),
        confirmLabel: label,
        cancelLabel: t('common.cancel'),
        tone: 'danger',
      });
      const current = itemsById.value.get(item.id);
      if (!confirmed || !current || current.type === 'app') return;
      if (
        current.type === 'folder' &&
        [...walk(current.children ?? [])].some(({ id }) => !folderItemIds.has(id))
      ) {
        showToast(t('desktop.deleteFolderChanged'), { kind: 'warning' });
        return;
      }
      const element = rootRef.value?.querySelector<HTMLElement>(
        `[data-item-id="${CSS.escape(item.id)}"]`,
      );
      const tile =
        current.type === 'widget'
          ? element
          : element?.querySelector<HTMLElement>('[data-icon-tile]');
      const color = current.iconColor || fallbackColor(current.url || current.widgetType || current.title);
      const snapshot = tile && !tile.closest('[inert], [data-drag-preview]')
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
    if (id === 'explore' || id === 'settings') {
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
