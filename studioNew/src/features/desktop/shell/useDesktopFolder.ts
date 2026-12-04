import { computed, nextTick, ref, shallowRef, watch, type Ref } from 'vue';
import type { DesktopItem } from '@/domain/desktop';
import type { Translate } from '@/i18n';
import type { useDesktopStore } from '../stores/desktop';
import { type getDesktopGridMetrics, nearestFolderInsertion } from '../engine/gridMetrics';
import { locateItem } from '../engine/layoutEngine';
import { showToast } from '@/shared/composables/useToast';

interface DesktopFolderOptions {
  store: ReturnType<typeof useDesktopStore>;
  rootRef: Ref<HTMLElement | null>;
  t: Translate;
  itemsById: Readonly<Ref<Map<string, DesktopItem>>>;
  metrics: Readonly<Ref<ReturnType<typeof getDesktopGridMetrics>>>;
  columns: Readonly<Ref<number>>;
  startRename: (item: DesktopItem) => void;
  focusDesktopItem: (id: string) => void;
}

export function useDesktopFolder({
  store,
  rootRef,
  t,
  itemsById,
  metrics,
  columns,
  startRename,
  focusDesktopItem,
}: DesktopFolderOptions) {
  const openedFolderId = ref<string | null>(null);
  const folderTrigger = shallowRef<HTMLElement | null>(null);
  const folderPointerOpened = ref(false);
  const folderOrigin = shallowRef<DOMRect | null>(null);
  const openedFolder = computed(() =>
    store.flatItems.find((item) => item.id === openedFolderId.value && item.type === 'folder'),
  );

  type DialogState =
    | { mode: 'add-link'; pageIndex: number; parentFolderId?: string; pointerTrigger?: HTMLElement }
    | { mode: 'add-widget'; pageIndex: number }
    | { mode: 'edit-link'; item: DesktopItem }
    | null;

  const dialog = ref<DialogState>(null);
  const duplicateItem = ref<DesktopItem | null>(null);

  function openFolder(item: DesktopItem, trigger?: HTMLElement, pointer = false): void {
    folderTrigger.value = trigger ?? null;
    folderPointerOpened.value = pointer;
    folderOrigin.value =
      (trigger?.querySelector('[data-icon-tile]') ?? trigger)?.getBoundingClientRect() ?? null;
    openedFolderId.value = item.id;
  }

  function openFolderLinkDialog(pointerTrigger?: HTMLElement): void {
    if (!openedFolderId.value) return;
    duplicateItem.value = null;
    dialog.value = {
      mode: 'add-link',
      pageIndex: store.currentPage,
      parentFolderId: openedFolderId.value,
      pointerTrigger,
    };
  }

  function createDesktopFolder({
    pageIndex,
    x,
    y,
  }: {
    pageIndex: number;
    x: number;
    y: number;
  }): void {
    const titles = new Set(
      store.layout.pages.flatMap((page) =>
        page.filter((item) => item.type === 'folder').map((item) => item.title),
      ),
    );
    const base = t('desktop.untitledFolder');
    let title = base;
    for (let suffix = 2; titles.has(title); suffix++) title = `${base} ${suffix}`;

    const grid = rootRef.value?.querySelector<HTMLElement>(
      `[data-page-drop="${pageIndex}"] [data-drag-grid]`,
    );
    const rect = grid?.getBoundingClientRect();
    const { columnWidth, rowHeight, gap } = metrics.value;
    const visible = store.desktopLayout.pages[pageIndex] ?? [];
    const before =
      rect &&
      visible[nearestFolderInsertion(visible, columns.value, {
        col: Math.max(
          0,
          Math.min(columns.value - 1, Math.round((x - rect.left - columnWidth / 2) / (columnWidth + gap))),
        ),
        row: Math.max(0, Math.round((y - rect.top - rowHeight / 2) / (rowHeight + gap))),
      })];
    const index = before ? store.layout.pages[pageIndex]?.indexOf(before) : undefined;
    const previous = store.layout;
    const folder = store.createFolder(title, pageIndex, index);
    if (!folder) {
      showToast(t('desktop.full'), { kind: 'warning' });
      return;
    }
    store.saveSnapshot(previous);
    startRename(folder);
  }

  function closeLinkDialog(added = false): void {
    const state = dialog.value;
    dialog.value = null;
    duplicateItem.value = null;
    const existingId = state?.mode === 'edit-link' ? state.item.id : undefined;
    void nextTick(() => {
      if (added) {
        const folder =
          state?.mode === 'add-link' && state.parentFolderId
            ? rootRef.value?.querySelector<HTMLElement>('[data-folder-dropout]')
            : null;
        const returnFocus = folder ?? rootRef.value;
        returnFocus?.focus({ preventScroll: true });
        return;
      }
      if (existingId) focusDesktopItem(existingId);
      if (!rootRef.value?.contains(document.activeElement))
        rootRef.value?.focus({ preventScroll: true });
    });
  }

  function submitLink(value: { title: string; url: string; icon: string }): void {
    const state = dialog.value;
    if (!state || state.mode === 'add-widget') return;

    if (state.mode === 'edit-link') {
      const current = itemsById.value.get(state.item.id);
      if (!current) {
        showToast(t('desktop.saveFailed'), { kind: 'error' });
        return;
      }
      if (value.url !== current.url) {
        const parent = locateItem(store.layout, current.id)?.parentFolderId;
        const duplicate = store.checkDuplicate(value.url, parent);
        if (duplicate && duplicate.id !== current.id) {
          duplicateItem.value = duplicate;
          return;
        }
      }
      if (
        value.title !== current.title ||
        value.url !== current.url ||
        value.icon !== (current.icon ?? '')
      ) {
        store.saveSnapshot();
        store.updateItem(current.id, value);
      }
      closeLinkDialog();
      return;
    }

    if (
      !store.canAddToPage(state.pageIndex) ||
      (state.parentFolderId && !itemsById.value.has(state.parentFolderId))
    ) {
      showToast(t('desktop.full'), { kind: 'warning' });
      return;
    }
    const item: DesktopItem = {
      id: `link-${typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : Date.now()}`,
      type: 'link',
      ...value,
    };
    const previous = store.layout;
    const duplicate = store.addItem(item, state.pageIndex, state.parentFolderId);
    if (duplicate) {
      duplicateItem.value = duplicate;
      return;
    }
    store.saveSnapshot(previous);
    closeLinkDialog(true);
  }

  // 文件夹可能在打开期间消失（最后一个子项移出，或文件夹被删除）。
  watch(openedFolder, (folder) => {
    if (!folder) openedFolderId.value = null;
  });

  return {
    openedFolderId,
    openedFolder,
    folderTrigger,
    folderPointerOpened,
    folderOrigin,
    openFolder,
    dialog,
    duplicateItem,
    openFolderLinkDialog,
    createDesktopFolder,
    closeLinkDialog,
    submitLink,
  };
}
