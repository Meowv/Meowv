import { computed, nextTick, onBeforeUnmount, onMounted, type Ref } from 'vue';
import type { DesktopItem } from '@/domain/desktop';
import type { Translate } from '@/i18n';
import type { useDesktopStore } from '../stores/desktop';
import { type useDesktopDrag, type KeyboardDirection } from '../composables/useDesktopDrag';
import { FOLDER_DROP_OUT_ID, PAGE_DROP_PREFIX } from '../engine/collisionEngine';
import { locateItem } from '../engine/layoutEngine';
import { desktopItemTitle } from '../items/itemTitle';

interface DesktopKeyboardOptions {
  store: ReturnType<typeof useDesktopStore>;
  drag: ReturnType<typeof useDesktopDrag>;
  rootRef: Ref<HTMLElement | null>;
  itemsById: Readonly<Ref<Map<string, DesktopItem>>>;
  openedFolderId: Ref<string | null>;
  t: Translate;
  goToPage: (index: number) => void;
  canRename: (item: DesktopItem) => boolean;
  startRename: (item: DesktopItem) => void;
  focusDesktopItem: (id: string) => void;
  blocked: () => boolean;
}

export function useDesktopKeyboard({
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
  blocked,
}: DesktopKeyboardOptions) {
  const keyboardDropTargetId = computed(() =>
    drag.isKeyboardDragging.value ? drag.targetId.value : null,
  );

  const KEYBOARD_DIRECTIONS: Record<string, KeyboardDirection> = {
    ArrowUp: 'up',
    ArrowDown: 'down',
    ArrowLeft: 'left',
    ArrowRight: 'right',
  };
  const keyboardTargetTitle = computed(() => {
    const id = drag.targetId.value;
    if (!id) return '';
    if (id === FOLDER_DROP_OUT_ID) return t('desktop.keyboardDragOutsideFolder');
    if (id.startsWith(PAGE_DROP_PREFIX)) {
      return t('desktop.moveToPageNumber', { page: Number(id.slice(PAGE_DROP_PREFIX.length)) + 1 });
    }
    const item = itemsById.value.get(id);
    return item ? desktopItemTitle(item, t) : '';
  });

  function cancelKeyboardDragAndRestoreFocus(): void {
    if (!drag.isKeyboardDragging.value) return;
    const id = drag.draggingId.value;
    drag.cancelKeyboardDrag();
    if (id) void nextTick(() => focusDesktopItem(id));
  }

  function finishKeyboardDrop(id: string): void {
    const location = locateItem(store.layout, id);
    if (!location) return;
    const parent = location.parentFolderId ?? null;
    const insideOpenFolder = parent === openedFolderId.value;
    if (!insideOpenFolder) openedFolderId.value = null;
    if (location.pageIndex !== store.currentPage) goToPage(location.pageIndex);
    const focusId = insideOpenFolder ? id : (parent ?? id);
    void nextTick(() => focusDesktopItem(focusId));
  }

  function onGlobalKeydown(event: KeyboardEvent): void {
    if (
      event.isComposing ||
      event.defaultPrevented ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      blocked()
    )
      return;

    if (drag.isKeyboardDragging.value) {
      const direction = KEYBOARD_DIRECTIONS[event.key];
      if (direction) {
        event.preventDefault();
        const id = drag.draggingId.value;
        drag.moveKeyboardTarget(direction);
        if (id) {
          void nextTick(() => {
            if (drag.isKeyboardDragging.value) focusDesktopItem(id);
          });
        }
        return;
      }
      if (event.key === 'Escape') {
        event.preventDefault();
        cancelKeyboardDragAndRestoreFocus();
        return;
      }
      if (event.key === 'Enter') {
        event.preventDefault();
        const id = drag.draggingId.value;
        drag.commitKeyboardDrag(!event.shiftKey);
        if (id) finishKeyboardDrop(id);
      } else if (event.key === 'Tab') {
        drag.cancelKeyboardDrag();
      } else if (event.key === ' ') {
        event.preventDefault();
      }
      return;
    }

    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      const root = rootRef.value;
      const target = event.target instanceof Element ? event.target : document.activeElement;
      if (!root || event.shiftKey || drag.isDragging.value || openedFolderId.value) return;
      if (target && target !== document.body && target !== document.documentElement) {
        if (
          !root.contains(target) ||
          target.closest('input, textarea, select, [role="menu"], [data-window-host], [data-window-id]') ||
          (target instanceof HTMLElement && target.isContentEditable)
        )
          return;
      }

      const page = store.currentPage + (event.key === 'ArrowLeft' ? -1 : 1);
      if (page < 0 || page >= store.totalPages) return;
      event.preventDefault();
      if (target?.closest('[data-page-drop]')) root.focus({ preventScroll: true });
      goToPage(page);
      return;
    }

    if (
      (event.key !== ' ' && event.key !== 'F2') ||
      event.repeat ||
      event.shiftKey ||
      drag.isDragging.value
    )
      return;
    const tile = document.activeElement;
    if (
      !(tile instanceof HTMLElement) ||
      !tile.hasAttribute('data-item-id') ||
      !rootRef.value?.contains(tile)
    )
      return;
    const inFolder = Boolean(tile.closest('[data-folder-panel]'));
    if (inFolder !== Boolean(openedFolderId.value)) return;
    const item = itemsById.value.get(tile.dataset.itemId ?? '');
    if (!item) return;
    if (event.key === 'F2') {
      if (!canRename(item)) return;
      event.preventDefault();
      startRename(item);
      return;
    }

    event.preventDefault();
    drag.startKeyboardDrag(item, inFolder ? 'folder' : 'page');
  }

  onMounted(() => window.addEventListener('keydown', onGlobalKeydown));
  onBeforeUnmount(() => window.removeEventListener('keydown', onGlobalKeydown));

  return { keyboardDropTargetId, keyboardTargetTitle, cancelKeyboardDragAndRestoreFocus };
}
