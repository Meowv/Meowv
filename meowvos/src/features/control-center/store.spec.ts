import { createPinia } from 'pinia';
import { expect, it, vi } from 'vitest';
import { ScopedStorage } from '@/core/storage/scopedStorage';
import { MemoryStorageAdapter } from '@/core/storage/storage';
import { validatePageSlots } from '@/shared/grid/reflow';
import { CONTROL_COLUMNS, controlItem, controlSlots, restoreControlLayout } from './layout';
import { readControlCenterStorage, useControlCenterStore } from './store';

function setup() {
  const adapter = new MemoryStorageAdapter();
  const serverOrigin = 'https://example.test';
  const guest = new ScopedStorage(adapter, { serverOrigin, userId: null });
  const account = new ScopedStorage(adapter, { serverOrigin, userId: 'one' });
  const store = useControlCenterStore(createPinia());
  store.restoreStorage(guest, null);
  return { adapter, guest, account, store };
}

it('preserves empty layouts and menu pins across scope switches with writes in flight', async () => {
  const { guest, account, store } = setup();
  for (const item of store.items) store.remove(item.id);
  for (const id of store.menuBar) store.unpin(id);
  const guestWrite = store.flush();

  store.restoreStorage(account, await readControlCenterStorage(account));
  expect(store.items).toHaveLength(9);
  expect(store.menuBar).toEqual(['network', 'battery']);
  store.pin('stage-manager', 'network');
  await Promise.all([guestWrite, store.flush()]);

  store.restoreStorage(guest, await readControlCenterStorage(guest));
  expect(store.items).toEqual([]);
  expect(store.menuBar).toEqual([]);
  expect(store.canUndo).toBe(false);
  expect(await readControlCenterStorage(account)).toMatchObject({
    menuBar: ['stage-manager', 'network', 'battery'],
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

it('retries the latest layout after a failed write', async () => {
  const { adapter, guest, store } = setup();
  const write = vi.spyOn(adapter, 'set').mockRejectedValue(new Error('storage full'));
  store.remove('control-network');
  await expect(store.flush()).rejects.toThrow('storage full');
  expect(store.persistError).toBe(true);
  write.mockRestore();
  await store.flush();
  expect(store.persistError).toBe(false);
  expect(await readControlCenterStorage(guest)).toMatchObject({ items: store.items });
});
