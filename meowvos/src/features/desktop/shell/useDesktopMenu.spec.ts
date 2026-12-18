import { createPinia } from 'pinia';
import { ref } from 'vue';
import { expect, it, vi } from 'vitest';
import { ScopedStorage } from '@/core/storage/scopedStorage';
import { MemoryStorageAdapter } from '@/core/storage/storage';
import type { DesktopItem } from '@/domain/desktop';
import { defaultT } from '@/i18n';
import { canEditItem } from '../items/canEditItem';
import { useDesktopStore } from '../stores/desktop';
import { useDesktopMenu } from './useDesktopMenu';

it('routes clock and countdown editing and preserves their layout menus', async () => {
  const clock: DesktopItem = {
    id: 'clock',
    type: 'widget',
    title: '时钟',
    widgetType: 'clock',
    widgetSize: 'medium',
  };
  const note: DesktopItem = {
    id: 'note',
    type: 'widget',
    title: '便笺',
    widgetType: 'stickyNote',
    widgetConfig: {
      widgetType: 'stickyNote',
      mode: 'single',
      noteId: '00000000-0000-4000-8000-000000000001',
    },
  };
  const countdown: DesktopItem = {
    id: 'countdown',
    type: 'widget',
    title: '倒计时',
    widgetType: 'countdown',
    widgetSize: 'small',
    widgetOpacity: 45,
    widgetConfig: {
      widgetType: 'countdown',
      eventName: '交付',
      targetDate: '2026-12-25T09:15:00Z',
    },
  };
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
  store.restoreStorage(storage, { layout: { pages: [[clock, note, countdown], [link]] } });
  const openWidgetConfig = vi.fn();
  const openLinkEdit = vi.fn();
  const menu = useDesktopMenu({
    store,
    rootRef: ref(null),
    itemsById: ref(
      new Map([
        [clock.id, clock],
        [note.id, note],
        [countdown.id, countdown],
        [link.id, link],
      ]),
    ),
    openedFolderId: ref(null),
    locked: ref(false),
    t: defaultT,
    // 菜单逻辑不依赖动效实现；用 stub 避免在组件外触发 onMounted/onBeforeUnmount。
    dissolve: {
      capture: vi.fn(),
      play: vi.fn(),
      playCaptured: vi.fn(),
      clear: vi.fn(),
      removeRestored: vi.fn(),
      remove: vi.fn(),
    },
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
  expect(ids()).toContain('edit');
  menu.handleItemMenu('edit');
  expect(openWidgetConfig).toHaveBeenCalledWith(clock);
  openWidgetConfig.mockClear();

  openMenu(note);
  expect(ids()).toEqual(expect.arrayContaining(['layout', 'delete']));
  expect(ids()).not.toContain('note:open');
  expect(ids()).not.toContain('note:change');
  expect(ids()).not.toContain('note:locate');
  expect(ids()).not.toContain('edit');
  menu.handleItemMenu('edit');
  expect(openWidgetConfig).not.toHaveBeenCalled();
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

  openMenu(countdown);
  expect(menu.ITEM_MENU.value.find(({ id }) => id === 'edit')?.label).toBe('编辑倒计时');
  menu.handleItemMenu('edit');
  expect(openWidgetConfig).toHaveBeenCalledWith(countdown);
  openMenu(countdown);
  expect(ids()).toContain('delete');
  expect(menu.ITEM_MENU.value.find(({ id }) => id === 'layout')?.grid?.map(({ id }) => id)).toEqual(
    ['size:mini', 'size:small', 'size:medium'],
  );
  menu.handleItemMenu('size:mini');
  expect(store.flatItems.find(({ id }) => id === countdown.id)).toMatchObject({
    ...countdown,
    widgetSize: 'mini',
  });
  expect(store.rollback()).toBe(true);
  expect(store.flatItems.find(({ id }) => id === countdown.id)).toMatchObject(countdown);
  await store.flush();
});
