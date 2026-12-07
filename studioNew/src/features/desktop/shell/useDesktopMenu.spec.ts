import { createPinia } from 'pinia';
import { ref } from 'vue';
import { expect, it, vi } from 'vitest';
import { ScopedStorage } from '@/core/storage/scopedStorage';
import { MemoryStorageAdapter } from '@/core/storage/storage';
import type { DesktopItem } from '@/domain/desktop';
import { defaultT } from '@/i18n';
import { useItemDissolve } from '@/shared/composables/useItemDissolve';
import { canEditItem } from '../items/canEditItem';
import { useDesktopStore } from '../stores/desktop';
import { useDesktopMenu } from './useDesktopMenu';

it('keeps the clock configurable by click, while its context menu only changes layout', async () => {
  const clock: DesktopItem = {
    id: 'clock',
    type: 'widget',
    title: '时钟',
    widgetType: 'clock',
    widgetSize: 'medium',
  };
  const note: DesktopItem = { id: 'note', type: 'widget', title: '便签', widgetType: 'stickyNote' };
  const link: DesktopItem = {
    id: 'link',
    type: 'link',
    title: 'Link',
    url: 'https://example.test',
  };
  const storage = new ScopedStorage(new MemoryStorageAdapter(), {
    serverOrigin: 'https://example.test',
    userId: null,
  });
  const store = useDesktopStore(createPinia());
  store.restoreStorage(storage, { layout: { pages: [[clock, note], [link]] } });
  const openWidgetConfig = vi.fn();
  const openLinkEdit = vi.fn();
  const menu = useDesktopMenu({
    store,
    rootRef: ref(null),
    itemsById: ref(
      new Map([
        [clock.id, clock],
        [note.id, note],
        [link.id, link],
      ]),
    ),
    openedFolderId: ref(null),
    locked: ref(false),
    t: defaultT,
    dissolve: useItemDissolve(ref(null)),
    blocked: () => false,
    canRename: () => false,
    startRename: vi.fn(),
    openWidgetConfig,
    openLinkEdit,
    openCreationDialog: vi.fn(),
    openFolderLinkDialog: vi.fn(),
    openFeatureWindow: vi.fn(),
    createDesktopFolder: vi.fn(),
    tidyLayout: vi.fn(),
    undoLayout: vi.fn(),
  });
  const openMenu = (item: DesktopItem) => menu.onItemContext({ item, x: 0, y: 0 });
  const ids = () => menu.ITEM_MENU.value.map(({ id }) => id);

  expect(canEditItem(clock)).toBe(true);
  openMenu(clock);
  expect(ids()).toContain('delete');
  expect(ids()).toContain('pages');
  expect(ids()).not.toContain('edit');
  menu.handleItemMenu('edit');
  expect(openWidgetConfig).not.toHaveBeenCalled();

  openMenu(note);
  expect(ids()).toContain('edit');
  menu.handleItemMenu('edit');
  expect(openWidgetConfig).toHaveBeenCalledWith(note);
  openMenu(link);
  expect(ids()).toContain('edit');
  menu.handleItemMenu('edit');
  expect(openLinkEdit).toHaveBeenCalledWith(link);

  openMenu(clock);
  menu.handleItemMenu('size:mini');
  expect(store.flatItems.find(({ id }) => id === clock.id)?.widgetSize).toBe('mini');
  await store.flush();
  const restored = useDesktopStore(createPinia());
  restored.restoreStorage(storage, await restored.readStorage(storage));
  expect(restored.flatItems.find(({ id }) => id === clock.id)?.widgetSize).toBe('mini');
  expect(store.rollback()).toBe(true);
  expect(store.flatItems.find(({ id }) => id === clock.id)?.widgetSize).toBe('medium');
  await store.flush();
});
