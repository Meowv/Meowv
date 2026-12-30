import { APPS_APP_ID, EXPLORE_APP, WIDGETS_APP, withSystemApps } from '@/domain/systemApps';
import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, expect, it, vi } from 'vitest';
import { DESKTOP_LIMITS, type DesktopItem } from '@/domain/desktop';
import { ScopedStorage } from '@/core/storage/scopedStorage';
import { MemoryStorageAdapter } from '@/core/storage/storage';
import { useDesktopStore } from './desktop';
import { usePreferencesStore } from '@/features/preferences';
import { getGridColumns, resolvePageSlots, slotsOverlap } from '../engine/gridMetrics';
import { planPageReflow } from '../engine/freePlacement';

const link = (id: string): DesktopItem => ({
  id,
  title: id,
  type: 'link',
  url: `https://example.test/${id}`,
});

beforeEach(() => setActivePinia(createPinia()));

it('restores Dock pins and keeps built-in app shortcuts independent', async () => {
  const storage = new ScopedStorage(new MemoryStorageAdapter(), {
    serverOrigin: 'https://example.test',
    userId: null,
  });
  const explore = { ...EXPLORE_APP, position: { col: 1, row: 0 } };
  const settings = usePreferencesStore();
  settings.restoreStorage(storage, { dockPins: { pins: [explore.id] } });
  const desktop = useDesktopStore();
  desktop.restoreStorage(storage, { layout: { pages: [[explore, link('a')]] } });
  expect(desktop.dockPins).toEqual([APPS_APP_ID, explore.id]);
  expect(desktop.visiblePages[0]).toContainEqual(explore);

  desktop.pinToDock(WIDGETS_APP.id);
  desktop.removeItem(explore.id);
  expect(desktop.dockPins).toContain(explore.id);
  desktop.unpinFromDock(APPS_APP_ID);
  await desktop.flush();

  setActivePinia(createPinia());
  const restoredSettings = usePreferencesStore();
  restoredSettings.restoreStorage(storage, await restoredSettings.readStorage(storage));
  const restored = useDesktopStore();
  restored.restoreStorage(storage, await restored.readStorage(storage));
  expect(restored.dockPins).toEqual([APPS_APP_ID, explore.id, WIDGETS_APP.id]);
  expect(restored.visiblePages[0]?.map((item) => item.id)).toEqual(['a']);
});

it('rolls back a layout change and notifies listeners when persistence fails', async () => {
  vi.useFakeTimers();
  try {
    const storage = new ScopedStorage(
      {
        kind: 'memory',
        async get() {
          return null;
        },
        async set() {
          throw new Error('quota exceeded');
        },
        async remove() {},
        async keys() {
          return [];
        },
      },
      { serverOrigin: 'https://example.test', userId: null },
    );
    const desktop = useDesktopStore();
    desktop.restoreStorage(storage, {
      layout: { pages: [[link('before')]] },
      pendingSync: false,
    });
    const before = desktop.layout;
    let notifications = 0;
    desktop.onPersistFailure(() => {
      notifications += 1;
    });

    desktop.addItem(link('after'), 0);
    expect(desktop.layout).not.toBe(before);
    await vi.advanceTimersByTimeAsync(300);

    expect(desktop.layout).toBe(before);
    expect(desktop.persistError).toContain('quota exceeded');
    expect(notifications).toBe(1);
  } finally {
    vi.useRealTimers();
  }
});

it('tidies only the selected page and can roll it back', () => {
  const desktop = useDesktopStore();
  const big: DesktopItem = {
    id: 'big',
    title: 'Big',
    type: 'widget',
    widgetType: 'clock',
    widgetSize: 'medium',
    position: { col: 0, row: 0 },
  };
  const item = { ...link('nearby'), position: { col: 3, row: 0 } };
  desktop.restoreStorage(null, {
    layout: { pages: [[link('other')], [big, item]] },
    pendingSync: false,
  });
  const before = desktop.layout;
  desktop.setCurrentPage(1);

  expect(desktop.tidyLayout(1, 6)).toBe(true);
  expect(desktop.layout.pages[0]).toBe(before.pages[0]);
  expect(desktop.layout.pages[1]?.[0]).toBe(before.pages[1]?.[0]);
  expect(desktop.layout.pages[1]?.[1]?.position).toEqual({ col: 2, row: 0 });
  expect(desktop.tidyLayout(1, 6)).toBe(false);
  expect(desktop.canRollback).toBe(true);

  desktop.rollback();
  expect(desktop.layout).toEqual(before);
  expect(desktop.canRollback).toBe(false);
});

it('does not record a no-op tidy', () => {
  const desktop = useDesktopStore();
  desktop.restoreStorage(null, { layout: { pages: [[link('a'), link('b')]] }, pendingSync: false });
  const before = desktop.layout;
  expect(desktop.tidyLayout(0, 4)).toBe(false);
  expect(desktop.layout).toBe(before);
  expect(desktop.canRollback).toBe(false);
});

it('keeps an arbitrary empty slot through persistence and leaves the other items in place', async () => {
  const storage = new ScopedStorage(new MemoryStorageAdapter(), {
    serverOrigin: 'https://example.test',
    userId: null,
  });
  const desktop = useDesktopStore();
  const clock: DesktopItem = { id: 'clock', type: 'widget', title: 'Clock', widgetType: 'clock' };
  desktop.restoreStorage(storage, {
    layout: { pages: [[link('a'), clock, link('b')], [link('later')]] },
  });
  const original = desktop.layout;
  const originalSlots = resolvePageSlots(original.pages[0]!, 6);
  desktop.placeOnPage('a', 0, { col: 5, row: 4 }, 6);
  expect(desktop.layout.pages[0]?.find((item) => item.id === 'a')?.position).toEqual({
    col: 5,
    row: 4,
  });
  expect(resolvePageSlots(desktop.layout.pages[0]!, 6).get('clock')).toEqual(
    originalSlots.get('clock'),
  );
  expect(desktop.layout.pages[1]).toBe(original.pages[1]);
  const placed = desktop.layout;
  desktop.placeOnPage('clock', 0, { col: 5, row: 6 }, 6);
  expect(desktop.layout).toBe(placed);

  await desktop.flush();
  setActivePinia(createPinia());
  const reloadedSettings = usePreferencesStore();
  reloadedSettings.restoreStorage(storage, await reloadedSettings.readStorage(storage));
  const reloaded = useDesktopStore();
  reloaded.restoreStorage(storage, await reloaded.readStorage(storage));
  expect(resolvePageSlots(reloaded.layout.pages[0]!, 6).get('a')).toMatchObject({ col: 5, row: 4 });
  expect(resolvePageSlots(reloaded.layout.pages[0]!, 4).get('a')?.col).toBeLessThan(4);
  desktop.rollback();
  expect(desktop.layout).toEqual(original);
  expect(desktop.canRollback).toBe(false);
});

it('commits a multi-item reflow once, persists it and rolls back the whole page together', async () => {
  const storage = new ScopedStorage(new MemoryStorageAdapter(), {
    serverOrigin: 'https://example.test',
    userId: null,
  });
  const desktop = useDesktopStore();
  const widget: DesktopItem = {
    id: 'widget',
    type: 'widget',
    title: 'Widget',
    widgetSize: 'medium',
    position: { col: 0, row: 0 },
  };
  const icons = ['a', 'b', 'c', 'd'].map((id, index) => ({
    ...link(id),
    position: { col: 3 + (index % 2), row: Math.floor(index / 2) },
  }));
  desktop.restoreStorage(storage, {
    layout: { pages: [[widget, ...icons], [link('other-page')]] },
  });
  const original = desktop.layout;
  const mutation = vi.fn();
  desktop.onMutation(mutation);
  const plan = planPageReflow(original, 0, widget.id, { col: 3, row: 0 }, 6);

  expect(desktop.applyReflow(plan)).toBe(true);
  expect(desktop.layout.pages[1]).toBe(original.pages[1]);
  expect(mutation).toHaveBeenCalledTimes(1);
  expect(mutation.mock.calls[0]?.[0]).toMatchObject({
    reason: 'place',
    itemIds: ['widget', 'a', 'b', 'c', 'd'],
  });
  expect(desktop.applyReflow(plan)).toBe(false);
  await desktop.flush();
  setActivePinia(createPinia());
  const reloadedSettings = usePreferencesStore();
  reloadedSettings.restoreStorage(storage, await reloadedSettings.readStorage(storage));
  const reloaded = useDesktopStore();
  reloaded.restoreStorage(storage, await reloaded.readStorage(storage));
  expect(reloaded.layout).toEqual(desktop.layout);
  expect(desktop.rollback()).toBe(true);
  expect(desktop.layout).toEqual(original);
  expect(desktop.canRollback).toBe(false);
});

it('reorders an automatic top-level layout through the same grid transaction', () => {
  const desktop = useDesktopStore();
  desktop.restoreStorage(null, { layout: { pages: [[link('a'), link('b'), link('c')]] } });
  const original = desktop.layout;
  desktop.reorder('a', 'c', 6);
  const slots = resolvePageSlots(desktop.layout.pages[0]!, 6);
  expect([slots.get('a')?.col, slots.get('b')?.col, slots.get('c')?.col]).toEqual([2, 1, 0]);
  expect(desktop.rollback()).toBe(true);
  expect(desktop.layout).toEqual(original);
});

it('merges links on the last page with an empty page before it', () => {
  const desktop = useDesktopStore();
  const source = { ...link('source'), icon: '🗂️' };
  const target = { ...link('target'), iconColor: '#72d565' };
  const onMutation = vi.fn();
  desktop.restoreStorage(null, {
    layout: { pages: [[link('first')], [], [source, target]] },
    pendingSync: false,
  });
  desktop.setCurrentPage(2);
  desktop.onMutation(onMutation);

  expect(desktop.mergeToNewFolder(source.id, target.id)).toBe(true);
  const folder = desktop.layout.pages[2]?.[0];
  expect(folder).toMatchObject({ type: 'folder', title: target.title, children: [target, source] });
  expect(JSON.parse(JSON.stringify(desktop.layout.pages))).toEqual([[link('first')], [], [folder]]);
  expect(desktop.currentPage).toBe(2);
  expect(desktop.pendingSync).toBe(true);
  expect(onMutation).toHaveBeenCalledExactlyOnceWith({
    reason: 'merge',
    itemIds: [source.id, target.id, folder!.id],
  });
});

it('replaces the target slot after a source earlier on the page is removed', () => {
  const desktop = useDesktopStore();
  const before = link('before');
  const after = link('after');
  desktop.restoreStorage(null, {
    layout: { pages: [[link('source'), before, link('target'), after]] },
  });

  expect(desktop.mergeToNewFolder('source', 'target')).toBe(true);
  expect(desktop.layout.pages).toEqual([
    [before, expect.objectContaining({ type: 'folder' }), after],
  ]);
});

it('allows a merge that brings the total to the item limit', () => {
  const desktop = useDesktopStore();
  const fillers: DesktopItem = {
    id: 'fillers',
    title: 'Fillers',
    type: 'folder',
    children: Array.from({ length: DESKTOP_LIMITS.maxItems - 4 }, (_, i) => link(`filler-${i}`)),
  };
  desktop.restoreStorage(null, {
    layout: { pages: [[link('source'), link('target'), fillers]] },
  });

  expect(desktop.canCreateFolderByMerge).toBe(true);
  expect(desktop.mergeToNewFolder('source', 'target')).toBe(true);
  expect(desktop.itemCount).toBe(DESKTOP_LIMITS.maxItems);
  expect(desktop.canCreateFolderByMerge).toBe(false);
});

it('rejects a merge over the item limit and allows moving into an existing folder', () => {
  const desktop = useDesktopStore();
  const fillers: DesktopItem = {
    id: 'fillers',
    title: 'Fillers',
    type: 'folder',
    children: Array.from({ length: DESKTOP_LIMITS.maxItems - 3 }, (_, i) => link(`filler-${i}`)),
  };
  const onMutation = vi.fn();
  desktop.restoreStorage(null, {
    layout: { pages: [[link('source'), link('target'), fillers]] },
    pendingSync: false,
  });
  desktop.onMutation(onMutation);
  const before = desktop.layout;

  expect(desktop.canCreateFolderByMerge).toBe(false);
  expect(desktop.mergeToNewFolder('source', 'target')).toBe(false);
  expect(desktop.layout).toBe(before);
  expect(desktop.pendingSync).toBe(false);
  expect(onMutation).not.toHaveBeenCalled();

  expect(desktop.moveToFolder('source', fillers.id)).toBe(true);
  expect(desktop.itemCount).toBe(DESKTOP_LIMITS.maxItems);
  expect(desktop.layout.pages[0]?.[1]?.children?.at(-1)).toEqual(link('source'));
});

it('counts the source folder folding when a merge starts at the item limit', () => {
  const desktop = useDesktopStore();
  const remaining = link('remaining');
  const sourceFolder: DesktopItem = {
    id: 'folder',
    title: 'Folder',
    type: 'folder',
    children: [link('source'), remaining],
  };
  const fillers: DesktopItem = {
    id: 'fillers',
    title: 'Fillers',
    type: 'folder',
    children: Array.from({ length: DESKTOP_LIMITS.maxItems - 5 }, (_, i) => link(`filler-${i}`)),
  };
  desktop.restoreStorage(null, {
    layout: { pages: [[sourceFolder, fillers], [], [link('target')]] },
  });

  expect(desktop.itemCount).toBe(DESKTOP_LIMITS.maxItems);
  expect(desktop.mergeToNewFolder('source', 'target')).toBe(true);
  expect(desktop.layout.pages).toEqual([
    [remaining, fillers],
    [],
    [expect.objectContaining({ type: 'folder', children: [link('target'), link('source')] })],
  ]);
  expect(desktop.itemCount).toBe(DESKTOP_LIMITS.maxItems);
});

it('rejects invalid page targets and clamps the current page when the layout shrinks', () => {
  const desktop = useDesktopStore();
  desktop.restoreStorage(null, {
    layout: { pages: [[link('first')], [link('last')]] },
    pendingSync: false,
  });
  desktop.setCurrentPage(2);
  const layout = desktop.layout;

  desktop.moveToPage('first', DESKTOP_LIMITS.maxPages);
  desktop.moveToPage('first', Number.NaN);
  expect(desktop.layout).toBe(layout);

  desktop.removeItem('last');
  expect(desktop.currentPage).toBe(1);
  expect(desktop.visiblePages).toHaveLength(2);
});

it('restores the last page per account and clamps it when a remote layout has fewer pages', async () => {
  const adapter = new MemoryStorageAdapter();
  const storage = new ScopedStorage(adapter, {
    serverOrigin: 'https://example.test',
    userId: 'one',
  });
  const other = new ScopedStorage(adapter, { ...storage.scope, userId: 'two' });
  const layout = { pages: [[link('first')], [link('second')], [link('third')]] };
  const settings = usePreferencesStore();
  settings.restoreStorage(storage, null);
  const desktop = useDesktopStore();
  desktop.restoreStorage(storage, { layout, pendingSync: false });
  await desktop.flush();
  const onMutation = vi.fn();
  desktop.onMutation(onMutation);
  desktop.setCurrentPage(2);
  await settings.flushLocalWrites();
  expect(onMutation).not.toHaveBeenCalled();
  expect(desktop.pendingSync).toBe(false);

  setActivePinia(createPinia());
  const reloadedSettings = usePreferencesStore();
  reloadedSettings.restoreStorage(storage, await reloadedSettings.readStorage(storage));
  const reloaded = useDesktopStore();
  reloaded.restoreStorage(storage, await reloaded.readStorage(storage));
  expect(reloaded.currentPage).toBe(2);
  reloaded.replaceLayout({ pages: [[link('updated')], ...layout.pages.slice(1)] }, 'sync');
  expect(reloaded.currentPage).toBe(2);
  reloaded.replaceLayout({ pages: [layout.pages[0]!] }, 'sync');
  expect(reloaded.currentPage).toBe(1);
  await reloadedSettings.flushLocalWrites();
  expect(await storage.getJson('settings')).toMatchObject({ currentPage: 1 });
  await reloaded.flush();

  reloadedSettings.restoreStorage(other, await reloadedSettings.readStorage(other));
  reloaded.restoreStorage(other, await reloaded.readStorage(other));
  expect(reloaded.currentPage).toBe(0);
});

it('inserts a new widget at its drop target and publishes one layout change', () => {
  const desktop = useDesktopStore();
  desktop.restoreStorage(null, { layout: { pages: [[link('before'), link('target')]] } });
  const onMutation = vi.fn();
  desktop.onMutation(onMutation);

  expect(desktop.addWidget('calculator', 'small', { widgetType: 'calculator' }, 0, 'target')).toBe(
    true,
  );

  const [before, widget, target] = desktop.layout.pages[0]!;
  expect([before?.id, widget?.widgetType, target?.id]).toEqual(['before', 'calculator', 'target']);
  expect(onMutation).toHaveBeenCalledExactlyOnceWith({ reason: 'add', itemIds: [widget!.id] });
});

it('keeps the layout unchanged when a drop target disappears or the page is beyond capacity', () => {
  const desktop = useDesktopStore();
  desktop.restoreStorage(null, { layout: { pages: [[link('before')]] } });
  const previous = desktop.layout;
  const onMutation = vi.fn();
  desktop.onMutation(onMutation);
  const config = { widgetType: 'calculator' } as const;

  expect(desktop.addWidget('calculator', 'small', config, 0, 'missing')).toBe(false);
  expect(desktop.addWidget('calculator', 'small', config, DESKTOP_LIMITS.maxPages)).toBe(false);
  expect(desktop.layout).toBe(previous);
  expect(onMutation).not.toHaveBeenCalled();
});

it('hides a pinned link from the desktop and restores it in place when unpinned', () => {
  const desktop = useDesktopStore(createPinia());
  const layout = { pages: [[link('first'), link('second')]] };
  desktop.restoreStorage(null, { layout });
  const links = () =>
    desktop.desktopLayout.pages[0]?.filter((item) => item.type === 'link').map((item) => item.id);
  expect(links()).toEqual(['first', 'second']);

  desktop.pinToDock('first');
  expect(
    desktop.layout.pages[0]?.filter((item) => item.type === 'link').map((item) => item.id),
  ).toEqual(['first', 'second']);
  expect(links()).toEqual(['second']);

  desktop.unpinFromDock('first');
  expect(links()).toEqual(['first', 'second']);
});

it('persists ordered Dock pins separately from the desktop and per account', async () => {
  const adapter = new MemoryStorageAdapter();
  const storage = new ScopedStorage(adapter, {
    serverOrigin: 'https://example.test',
    userId: 'one',
  });
  const other = new ScopedStorage(adapter, { ...storage.scope, userId: 'two' });
  const settings = usePreferencesStore();
  settings.restoreStorage(storage, { dockPins: { pins: [] } });
  const desktop = useDesktopStore();
  const layout = { pages: [[link('first'), link('second')]] };
  desktop.restoreStorage(storage, { layout });
  desktop.pinToDock('first');
  desktop.pinToDock('second', 0);
  desktop.pinToDock('first', 0);
  desktop.pinToDock('missing');
  expect(desktop.dockPins).toEqual(['first', 'second', APPS_APP_ID]);
  expect(desktop.layout).toEqual(withSystemApps(layout));

  await desktop.flush();
  expect(await storage.getJson('layout')).not.toHaveProperty('dockPins');
  expect(await other.getJson('settings')).toBeNull();
  settings.restoreStorage(storage, await settings.readStorage(storage));
  desktop.restoreStorage(storage, await desktop.readStorage(storage));
  expect(desktop.dockPins).toEqual(['first', 'second', APPS_APP_ID]);
  desktop.unpinFromDock('first');
  await desktop.flush();
  expect(await storage.getJson('settings')).toMatchObject({
    dockPins: { pins: ['second', APPS_APP_ID] },
  });
  expect(desktop.layout).toEqual(withSystemApps(layout));
});

it('preserves launcher order per storage scope and ignores duplicate or unknown IDs', async () => {
  const adapter = new MemoryStorageAdapter();
  const storage = new ScopedStorage(adapter, {
    serverOrigin: 'https://example.test',
    userId: 'one',
  });
  const other = new ScopedStorage(adapter, { ...storage.scope, userId: 'two' });
  const settings = usePreferencesStore();
  settings.restoreStorage(storage, null);
  const desktop = useDesktopStore();
  desktop.restoreStorage(storage, null);

  desktop.saveAppOrder(['app-calculator', 'unknown', EXPLORE_APP.id, 'app-calculator']);
  await desktop.flush();
  expect(await storage.getJson('settings')).toMatchObject({
    appOrder: ['app-calculator', EXPLORE_APP.id],
  });
  expect(await storage.getJson('layout')).not.toHaveProperty('appOrder');

  settings.restoreStorage(other, await settings.readStorage(other));
  desktop.restoreStorage(other, await desktop.readStorage(other));
  expect(desktop.appOrder).toEqual([]);
  settings.restoreStorage(storage, await settings.readStorage(storage));
  desktop.restoreStorage(storage, await desktop.readStorage(storage));
  expect(desktop.appOrder).toEqual(['app-calculator', EXPLORE_APP.id]);
});

it('keeps a stale write from clearing the new partition failure state', async () => {
  vi.useFakeTimers();
  try {
    let releaseStale: () => void = () => {};
    const stale = new Promise<void>((resolve) => {
      releaseStale = resolve;
    });
    const slow = new ScopedStorage(
      {
        kind: 'memory',
        async get() {
          return null;
        },
        async set() {
          await stale;
        },
        async remove() {},
        async keys() {
          return [];
        },
      },
      { serverOrigin: 'https://example.test', userId: 'a' },
    );
    const failing = new ScopedStorage(
      {
        kind: 'memory',
        async get() {
          return null;
        },
        async set() {
          throw new Error('quota exceeded');
        },
        async remove() {},
        async keys() {
          return [];
        },
      },
      { serverOrigin: 'https://example.test', userId: 'b' },
    );

    const desktop = useDesktopStore();
    desktop.restoreStorage(slow, { layout: { pages: [[link('a')]] }, pendingSync: false });
    desktop.addItem(link('a-next'), 0);
    await vi.advanceTimersByTimeAsync(300);

    // 旧分区的写入仍挂起时切换到新分区，新分区随后写入失败。
    desktop.restoreStorage(failing, { layout: { pages: [[link('b')]] }, pendingSync: false });
    desktop.addItem(link('b-next'), 0);
    await vi.advanceTimersByTimeAsync(300);
    expect(desktop.persistError).toContain('quota exceeded');

    releaseStale();
    await vi.advanceTimersByTimeAsync(0);

    // 旧分区的成功写入不得清除新分区的失败标记。
    expect(desktop.persistError).toContain('quota exceeded');
  } finally {
    vi.useRealTimers();
  }
});

it('strips legacy widget config type fields when restoring and saving a layout', async () => {
  const storage = new ScopedStorage(new MemoryStorageAdapter(), {
    serverOrigin: 'https://example.test',
    userId: null,
  });
  const desktop = useDesktopStore();
  const weather = {
    id: 'weather',
    type: 'widget',
    title: 'Weather',
    widgetType: 'weather',
    widgetSize: 'xlarge',
    widgetConfig: { widgetType: 'weather', type: 'weather' },
  } as unknown as DesktopItem;
  const clock = {
    id: 'clock',
    type: 'widget',
    title: 'Clock',
    widgetType: 'clock',
    widgetSize: 'medium',
    widgetConfig: { widgetType: 'clock', type: 'clock', timezone: '' },
  } as unknown as DesktopItem;
  desktop.restoreStorage(storage, { layout: { pages: [[weather, clock]] }, pendingSync: false });
  expect(desktop.layout.pages[0]?.find(({ id }) => id === 'weather')?.widgetConfig).toEqual({
    widgetType: 'weather',
  });
  expect(desktop.layout.pages[0]?.find(({ id }) => id === 'clock')?.widgetConfig).toEqual({
    widgetType: 'clock',
    timezone: '',
  });
  await desktop.flush();
  const persisted = await desktop.readStorage(storage);
  expect(JSON.stringify(persisted?.layout)).not.toContain('"type":"weather"');
  expect(JSON.stringify(persisted?.layout)).not.toContain('"type":"clock"');
});

it('expands a restored media tile without displacing a positioned neighbor', () => {
  const desktop = useDesktopStore();
  const old: DesktopItem = {
    id: 'legacy-music',
    type: 'widget',
    title: 'Music',
    widgetType: 'music',
    widgetSize: 'mini',
    position: { col: 1, row: 0 },
    widgetConfig: { widgetType: 'music', variant: 'vinyl' },
  };
  const neighbor = { ...link('neighbor'), position: { col: 2, row: 0 } };
  desktop.restoreStorage(null, { layout: { pages: [[old, neighbor]] } });
  const page = desktop.visiblePages[0]!;
  expect(page.find(({ id }) => id === old.id)).toMatchObject({
    widgetSize: 'medium',
    widgetConfig: { variant: 'artwork' },
  });
  const columns = getGridColumns(typeof window === 'undefined' ? 0 : window.innerWidth);
  const slots = resolvePageSlots(page, columns);
  expect(slots.get(neighbor.id)).toMatchObject(neighbor.position);
  expect(slotsOverlap(slots.get(old.id)!, slots.get(neighbor.id)!)).toBe(false);
});

it('keeps a compact player near its previous row and restores daily widgets idempotently', () => {
  const desktop = useDesktopStore();
  const music: DesktopItem = {
    id: 'player',
    type: 'widget',
    title: 'Music',
    widgetType: 'music',
    widgetSize: 'small',
    position: { col: 0, row: 20 },
    widgetConfig: { widgetType: 'music', variant: 'artwork' },
  };
  const daily: DesktopItem = {
    ...music,
    id: 'daily',
    widgetSize: 'medium',
    position: { col: 0, row: 21 },
    widgetConfig: { widgetType: 'music', variant: 'daily' },
  };
  desktop.restoreStorage(null, { layout: { pages: [[], [music, daily]] } });
  const page = desktop.layout.pages[1]!;
  expect(page[0]).toMatchObject({ ...music, widgetSize: 'medium', position: { col: 0, row: 19 } });
  expect(page[1]).toEqual(daily);
  desktop.restoreStorage(null, { layout: desktop.layout });
  expect(desktop.layout.pages[1]).toEqual(page);
});

it('normalizes a restored radio tile and updates its style without moving it', () => {
  const desktop = useDesktopStore();
  const radio: DesktopItem = {
    id: 'legacy-radio',
    type: 'widget',
    title: 'Radio',
    widgetType: 'radio',
    widgetSize: 'large',
    position: { col: 0, row: 2 },
    widgetConfig: { widgetType: 'radio', variant: 'artwork' },
  };
  desktop.restoreStorage(null, { layout: { pages: [[radio]] } });
  expect(desktop.layout.pages[0]?.find(({ id }) => id === radio.id)).toMatchObject({
    ...radio,
    widgetSize: 'medium',
    widgetConfig: { widgetType: 'radio', variant: 'waveform' },
  });
  desktop.updateItem(radio.id, { widgetSize: 'small' });
  expect(desktop.layout.pages[0]?.find(({ id }) => id === radio.id)).toMatchObject({
    widgetSize: 'medium',
    widgetConfig: { widgetType: 'radio', variant: 'waveform' },
  });
});

it('moves an item to a precise slot on another page in one transaction', () => {
  const desktop = useDesktopStore();
  desktop.restoreStorage(null, {
    layout: { pages: [[link('first'), link('second')], [link('third')]] },
    pendingSync: false,
  });
  const columns = getGridColumns(1024);
  const previous = desktop.layout;

  expect(desktop.moveToPageAtPosition('first', 1, { col: 0, row: 0 }, columns)).toBe(true);

  expect(desktop.layout.pages[0]!.map((item) => item.id)).toEqual(['second']);
  const target = desktop.layout.pages[1]!;
  expect(target.map((item) => item.id).sort()).toEqual(['first', 'third']);
  expect(target.find((item) => item.id === 'first')?.position).toEqual({ col: 0, row: 0 });
  expect(target.find((item) => item.id === 'third')?.position).not.toEqual({ col: 0, row: 0 });
  expect(desktop.canRollback).toBe(true);
  expect(desktop.pendingSync).toBe(true);

  // 一次撤销回到原始布局。
  expect(desktop.rollback()).toBe(true);
  expect(desktop.layout).toEqual(previous);
});

it('rejects cross-page placement for invalid targets and folders', () => {
  const desktop = useDesktopStore();
  const folder: DesktopItem = {
    id: 'folder',
    type: 'folder',
    title: 'Folder',
    children: [link('child')],
  };
  desktop.restoreStorage(null, {
    layout: { pages: [[link('first')], [folder]] },
    pendingSync: false,
  });
  const columns = getGridColumns(1024);
  const layout = desktop.layout;

  expect(desktop.moveToPageAtPosition('first', 1, { col: 99, row: 0 }, columns)).toBe(false);
  expect(desktop.moveToPageAtPosition('first', 0, { col: 0, row: 0 }, columns)).toBe(false);
  expect(desktop.moveToPageAtPosition('missing', 1, { col: 0, row: 0 }, columns)).toBe(false);
  expect(desktop.moveToPageAtPosition('child', 0, { col: 1, row: 0 }, columns)).toBe(false);
  expect(desktop.layout).toBe(layout);
});
