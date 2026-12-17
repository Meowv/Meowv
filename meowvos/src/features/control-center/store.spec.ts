import { createPinia, setActivePinia } from 'pinia';
import { usePreferencesStore } from '@/features/preferences';
import { expect, it, vi } from 'vitest';
import { ScopedStorage } from '@/core/storage/scopedStorage';
import { MemoryStorageAdapter } from '@/core/storage/storage';
import { validatePageSlots } from '@/shared/grid/reflow';
import { CONTROL_COLUMNS, controlItem, controlSlots, restoreControlLayout } from './layout';
import { useControlCenterStore } from './store';

function setup() {
  const adapter = new MemoryStorageAdapter();
  const serverOrigin = 'https://example.test';
  const guest = new ScopedStorage(adapter, { serverOrigin, userId: null });
  const account = new ScopedStorage(adapter, { serverOrigin, userId: 'one' });
  setActivePinia(createPinia());
  const settings = usePreferencesStore();
  settings.restoreStorage(guest, null);
  const store = useControlCenterStore();
  store.restoreStorage(guest, null);
  return { adapter, guest, account, store, settings };
}

it('preserves empty layouts and menu pins across scope switches with writes in flight', async () => {
  const { guest, account, store, settings } = setup();
  for (const item of store.items) store.remove(item.id);
  for (const id of store.menuBar) store.unpin(id);
  const guestWrite = store.flush();
  await guestWrite;

  settings.restoreStorage(account, await settings.readStorage(account));
  store.restoreStorage(account, undefined);
  expect(store.items).toHaveLength(12);
  expect(store.menuBar).toEqual(['network', 'battery']);
  store.pin('stage-manager', 'network');
  await Promise.all([guestWrite, store.flush()]);

  settings.restoreStorage(guest, await settings.readStorage(guest));
  store.restoreStorage(guest, undefined);
  expect(store.items).toEqual([]);
  expect(store.menuBar).toEqual([]);
  expect(store.canUndo).toBe(false);
  const accountSettings = await settings.readStorage(account);
  expect(accountSettings).toMatchObject({
    controlCenter: {
      menuBar: ['stage-manager', 'network', 'battery'],
    },
  });
});

it('keeps one slot per known control and preserves valid saved positions while repairing the rest', () => {
  const layout = restoreControlLayout({
    version: 1,
    items: [
      null,
      controlItem('missing', '1x1'),
      controlItem('battery', '4x2', 9, 0),
      controlItem('network', '2x1', 0, 0),
      controlItem('network', '1x1', 2, 2),
      controlItem('appearance', '4x2', 2, 0),
    ],
    menuBar: ['battery', 'battery', 'settings', 'network', 'missing'],
  });
  expect(layout.menuBar).toEqual(['battery', 'network']);
  expect(layout.items).toHaveLength(3);
  expect(layout.items.find((item) => item.controlId === 'battery')?.size).toBe('2x1');
  expect(layout.items.find((item) => item.controlId === 'network')?.position).toEqual({
    col: 0,
    row: 0,
  });
  expect(validatePageSlots(controlSlots(layout.items), CONTROL_COLUMNS)).toBe(true);
});

it('reflows a collision, clamps resized controls at the right edge and can undo a reset', () => {
  const { store } = setup();
  store.move('control-stage-manager', { col: 1, row: 0 });
  expect(store.items.find((item) => item.id === 'control-stage-manager')?.position).toEqual({
    col: 1,
    row: 0,
  });
  store.resize('control-battery', '1x1');
  store.move('control-battery', { col: 3, row: 0 });
  store.resize('control-battery', '2x1');
  expect(store.items.find((item) => item.id === 'control-battery')?.position).toEqual({
    col: 2,
    row: 0,
  });
  expect(validatePageSlots(controlSlots(store.items), CONTROL_COLUMNS)).toBe(true);
  const beforeReset = store.items;
  store.reset();
  expect(store.items).not.toEqual(beforeReset);
  store.undo();
  expect(store.items).toEqual(beforeReset);
});

it('migrates old media controls once and reserves unrelated controls first', async () => {
  const { guest, store, settings } = setup();
  const neighbor = controlItem('network', '2x1', 0, 5);
  const previous = {
    version: 1,
    menuBar: [],
    items: [
      controlItem('music-playback', '4x1', 0, 4),
      neighbor,
      controlItem('radio-playback', '4x2', 0, 0),
    ],
  };
  await settings.writeExtra('controlCenter', previous);
  store.restoreStorage(guest, null);
  await store.flush();
  expect(store.items[0]).toMatchObject({ size: '4x2', position: { col: 0, row: 3 } });
  expect(store.items[1]).toEqual(neighbor);
  expect(store.items[2]?.size).toBe('2x2');
  expect(validatePageSlots(controlSlots(store.items), CONTROL_COLUMNS)).toBe(true);
  const saved = settings.readExtra('controlCenter');
  expect(saved).toEqual(restoreControlLayout(saved));
  expect(saved).toMatchObject({ items: store.items });
});

it('retries the latest layout after a failed write', async () => {
  const { adapter, guest, store, settings } = setup();
  const write = vi.spyOn(adapter, 'set').mockRejectedValue(new Error('storage full'));
  store.remove('control-network');
  await expect(store.flush()).rejects.toThrow();
  expect(store.persistError).toBe(true);
  write.mockRestore();
  await store.flush();
  expect(store.persistError).toBe(false);
  expect(await settings.readStorage(guest)).toMatchObject({
    controlCenter: { items: store.items },
  });
});

it('uses the expanded default and only exposes the curated sizes', async () => {
  const { controlDefinitions, controlCategories } = await import('./registry');
  expect(controlCategories).toEqual(['connection', 'appearance', 'desktop', 'media', 'system']);
  expect(Object.fromEntries(controlDefinitions.map((d) => [d.id, d.sizes]))).toEqual({
    network: ['1x1', '2x1'],
    battery: ['1x1', '2x1'],
    appearance: ['1x1', '4x1'],
    brightness: ['4x1'],
    'dynamic-wallpaper': ['1x1', '2x1'],
    'next-wallpaper': ['1x1'],
    'stage-manager': ['1x1', '2x1'],
    'dock-auto-hide': ['1x1', '2x1'],
    fullscreen: ['1x1'],
    'wake-lock': ['1x1', '2x1'],
    'lock-screen': ['1x1', '2x1'],
    sound: ['4x1'],
    'now-playing': ['2x2'],
    'radio-playback': ['2x2'],
    'music-playback': ['2x2', '4x2'],
  });
  const { store } = setup();
  const items = store.items;
  expect(items.map((item) => item.position.row)).toEqual([0, 0, 1, 2, 2, 2, 2, 3, 4, 5, 5, 6]);
  expect(items.map((item) => item.controlId)).toEqual([
    'network',
    'battery',
    'appearance',
    'stage-manager',
    'lock-screen',
    'wake-lock',
    'fullscreen',
    'brightness',
    'sound',
    'now-playing',
    'dock-auto-hide',
    'dynamic-wallpaper',
  ]);
  const previous = [
    controlItem('network', '2x1', 0, 0),
    controlItem('battery', '2x1', 2, 0),
    controlItem('appearance', '4x1', 0, 1),
    controlItem('stage-manager', '1x1', 0, 2),
    controlItem('dynamic-wallpaper', '1x1', 1, 2),
    controlItem('wake-lock', '1x1', 2, 2),
    controlItem('fullscreen', '1x1', 3, 2),
    controlItem('lock-screen', '2x1', 1, 3),
  ];
  expect(restoreControlLayout({ version: 1, items: previous, menuBar: ['appearance'] })).toEqual({
    version: 1,
    items,
    menuBar: ['appearance'],
  });
  const older = [
    controlItem('network', '2x1', 0, 0),
    controlItem('battery', '2x1', 2, 0),
    controlItem('appearance', '4x2', 0, 1),
    controlItem('stage-manager', '1x1', 0, 3),
    controlItem('dynamic-wallpaper', '1x1', 1, 3),
    controlItem('wake-lock', '1x1', 2, 3),
    controlItem('fullscreen', '1x1', 3, 3),
    controlItem('lock-screen', '2x1', 2, 4),
  ];
  expect(
    restoreControlLayout({
      version: 1,
      items: [...older, controlItem('settings', '2x1', 0, 5)],
      menuBar: [],
    }),
  ).toEqual({ version: 1, items, menuBar: [] });
  store.add('network', '1x1');
  store.add('fullscreen', '2x1');
  store.add('clock', '1x1');
  expect(store.items).toEqual(items);
});

it('upgrades the old default in memory without saving or overriding dedicated custom cards', async () => {
  const { guest, store, settings } = setup();
  const expected = store.items;
  const oldItems = expected.map((item) =>
    item.controlId === 'now-playing' ? controlItem('music-playback', '2x2', 0, 5) : item,
  );
  const previous = { version: 1, items: oldItems, menuBar: ['appearance'], brightness: 66 };
  await settings.writeExtra('controlCenter', previous);
  const write = vi.spyOn(settings, 'writeExtra');
  store.restoreStorage(guest, undefined);
  await store.flush();
  expect(store.items).toEqual(expected);
  expect(store.menuBar).toEqual(['appearance']);
  expect(store.brightness).toBe(66);
  expect(write).not.toHaveBeenCalled();
  expect(settings.readExtra('controlCenter')).toEqual(previous);
  expect(restoreControlLayout({ ...previous, mediaLayoutExplicit: true }).items).toEqual(oldItems);
  store.pin('network');
  await store.flush();
  expect(settings.readExtra('controlCenter')).toMatchObject({
    mediaLayoutExplicit: true,
    items: expected,
  });

  const custom = {
    version: 1,
    items: [...oldItems, controlItem('radio-playback', '2x2', 2, 7)],
    menuBar: [],
  };
  await settings.writeExtra('controlCenter', custom);
  write.mockClear();
  store.restoreStorage(guest, undefined);
  await store.flush();
  expect(store.items).toEqual(custom.items);
  expect(write).not.toHaveBeenCalled();
  write.mockRestore();
});

it.each(['2x1', '4x2'] as const)(
  'migrates appearance %s without moving neighbors or resetting pins',
  async (size) => {
    const { guest, store, settings } = setup();
    const neighbor = controlItem('battery', '2x1', 2, 3);
    const previous = {
      version: 1,
      items: [
        controlItem('appearance', size, 0, 3),
        neighbor,
        controlItem('dockSize', '4x1'),
        controlItem('stage-auto-hide', '1x1'),
        controlItem('music', '2x1'),
        controlItem('settings', '1x1', 3, 0),
        controlItem('fullscreen', '2x1', 0, 8),
      ],
      menuBar: ['appearance', 'music', 'fullscreen', 'fullscreen'],
    };
    await settings.writeExtra('controlCenter', previous);
    const write = vi.spyOn(settings, 'writeExtra');
    store.restoreStorage(guest, null);
    await store.flush();
    expect(store.items.map((item) => item.size)).toEqual(['4x1', '2x1', '1x1']);
    expect(store.items[1]).toEqual(neighbor);
    expect(store.items[2]?.position.row).toBe(8);
    expect(store.menuBar).toEqual(['appearance', 'fullscreen']);
    expect(validatePageSlots(controlSlots(store.items), CONTROL_COLUMNS)).toBe(true);
    const saved = settings.readExtra('controlCenter');
    expect(saved).toEqual(restoreControlLayout(saved));
    store.restoreStorage(guest, null);
    await store.flush();
    expect(write).toHaveBeenCalledTimes(1);
  },
);

it('previews page brightness locally, saves on release and restores full brightness on removal', async () => {
  const { guest, account, store, settings } = setup();
  expect(store.brightness).toBe(100);
  store.add('brightness', '4x1');
  await store.flush();
  const write = vi.spyOn(settings, 'writeExtra');
  store.setBrightness(52, true);
  expect(store.brightness).toBe(52);
  store.clearBrightnessPreview();
  expect(store.brightness).toBe(100);
  expect(write).not.toHaveBeenCalled();
  store.setBrightness(52);
  await store.flush();
  store.restoreStorage(guest, null);
  await store.flush();
  expect(write).toHaveBeenCalledTimes(1);
  expect(store.brightness).toBe(52);
  expect(store.canUndo).toBe(false);
  store.pin('appearance');
  store.setBrightness(0);
  store.undo();
  expect(store.brightness).toBe(30);
  store.remove('control-brightness');
  expect(store.brightness).toBe(100);
  store.undo();
  expect(store.brightness).toBe(30);
  await store.flush();
  settings.restoreStorage(account, null);
  store.restoreStorage(account, null);
  expect(store.brightness).toBe(100);
});

it('ignores stale or unsafe dimming and reuses the system artwork for controls', async () => {
  const { getControlDefinition } = await import('./registry');
  expect(getControlDefinition('dock-auto-hide')?.systemIcon).toBe('dock');
  expect(getControlDefinition('stage-manager')?.systemIcon).toBe('stage');
  expect(getControlDefinition('dynamic-wallpaper')?.appIcon).toBe('wallpapers');
  expect(getControlDefinition('next-wallpaper')?.icon).toBe('player-skip-forward-filled');
  const layout = { version: 1, items: [controlItem('brightness', '4x1')], menuBar: [] };
  for (const brightness of [0, -4, 101, NaN, '50']) {
    expect(restoreControlLayout({ ...layout, brightness }).brightness).toBeUndefined();
  }
  expect(restoreControlLayout({ ...layout, items: [], brightness: 40 }).brightness).toBeUndefined();
});

it('keeps compact appearance and lock controls while retiring settings', () => {
  const items = [controlItem('appearance', '1x1', 1, 2), controlItem('lock-screen', '1x1', 2, 2)];
  expect(
    restoreControlLayout({ version: 1, items: [...items, controlItem('settings', '2x1')] }).items,
  ).toEqual(items);
});
