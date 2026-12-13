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
  expect(store.items).toHaveLength(9);
  expect(store.menuBar).toEqual(['network', 'battery']);
  store.pin('stage-manager', 'network');
  await Promise.all([guestWrite, store.flush()]);

  settings.restoreStorage(guest, await settings.readStorage(guest));
  store.restoreStorage(guest, undefined);
  expect(store.items).toEqual([]);
  expect(store.menuBar).toEqual([]);
  expect(store.canUndo).toBe(false);
  const accountSettings = await settings.readStorage(account);
  expect(accountSettings).toMatchObject({ controlCenter: {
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
  const neighbor = controlItem('network','2x1',0,5);
  const previous = {version:1, menuBar:[],items:[
    controlItem('music-playback','4x1',0,4),neighbor,controlItem('radio-playback','4x2',0,0)
  ]};
  await settings.writeExtra('controlCenter',previous);
  store.restoreStorage(guest, null);
  await store.flush();
  expect(store.items[0]).toMatchObject({size:'4x2',position:{col:0,row:3}});
  expect(store.items[1]).toEqual(neighbor);
  expect(store.items[2]?.size).toBe('2x2');
  expect(validatePageSlots(controlSlots(store.items),CONTROL_COLUMNS)).toBe(true);
  const saved=settings.readExtra('controlCenter');
  expect(saved).toEqual(restoreControlLayout(saved));
  expect(saved).toMatchObject({items:store.items});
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
  expect(await settings.readStorage(guest)).toMatchObject({ controlCenter: { items: store.items } });
});
