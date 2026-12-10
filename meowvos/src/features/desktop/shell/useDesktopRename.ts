import { nextTick, ref, watch, type Ref } from 'vue';
import type { DesktopItem } from '@/domain/desktop';
import type { useDesktopStore } from '../stores/desktop';
import { locateItem } from '../engine/layoutEngine';

export function useDesktopRename(
  store: ReturnType<typeof useDesktopStore>,
  openedFolderId: Ref<string | null>,
  itemsById: Readonly<Ref<Map<string, DesktopItem>>>,
  focusDesktopItem: (id: string) => void,
) {
  const renamingId = ref<string | null>(null);

  function canRename(item: DesktopItem): boolean {
    return item.type === 'link' || item.type === 'folder';
  }

  function startRename(item: DesktopItem): void {
    if (canRename(item)) renamingId.value = item.id;
  }

  function saveItemName(id: string, value: string | null): void {
    const title = value?.trim();
    const item = itemsById.value.get(id);
    if (item && title && title !== item.title) {
      store.saveSnapshot();
      store.updateItem(id, { title });
    }
  }

  function finishRename(id: string, title: string | null, restoreFocus: boolean): void {
    if (renamingId.value !== id) return;
    renamingId.value = null;
    saveItemName(id, title);
    if (restoreFocus) void nextTick(() => focusDesktopItem(id));
  }

  watch([() => store.currentPage, openedFolderId, itemsById], () => {
    const id = renamingId.value;
    if (!id) return;
    const location = locateItem(store.layout, id);
    if (
      !location ||
      location.pageIndex !== store.currentPage ||
      (location.parentFolderId ?? null) !== openedFolderId.value
    )
      renamingId.value = null;
  });

  return { renamingId, canRename, startRename, saveItemName, finishRename };
}
