import { createPinia, setActivePinia } from 'pinia';
import { usePreferencesStore } from '@/features/preferences';
import { describe, expect, it, vi } from 'vitest';
import { ScopedStorage } from '@/core/storage/scopedStorage';
import { MemoryStorageAdapter } from '@/core/storage/storage';
import { validatePageSlots } from '../engine/reflowEngine';
import { CENTER_COLUMNS, centerGridMetrics } from './widgetCenterLayout';
import { useWidgetCenterStore } from './widgetCenterStore';

function setup() {
  const adapter = new MemoryStorageAdapter();
  const storage = new ScopedStorage(adapter, {
    serverOrigin: 'https://example.test',
    userId: 'one',
  });
  setActivePinia(createPinia());
  const settings = usePreferencesStore();
  settings.restoreStorage(storage, null);
  const store = useWidgetCenterStore();
  store.restoreStorage(storage, null);
  return { adapter, storage, store, settings };
}

describe('widget center', () => {
  it('saves countdown size and config as one reversible layout change', async () => {
    const { store, settings, storage } = setup();
    const config = {
      widgetType: 'countdown' as const,
      targetDate: '2030-01-01T00:00:00Z',
      eventName: '旅行',
    };
    const id = store.addWidget('countdown', 'mini', config)!;
    const original = store.items;
    const changed = { ...config, eventName: '假期' };
    expect(store.updateConfig(id, changed, true, 'medium')).toBe(true);
    expect(store.findItem(id)).toMatchObject({ widgetSize: 'medium', widgetConfig: changed });
    expect(validatePageSlots(store.slots, CENTER_COLUMNS)).toBe(true);
    expect(store.rollback()).toBe(true);
    expect(store.items).toEqual(original);
    expect(store.updateConfig(id, changed, true, 'small')).toBe(true);
    await store.flush();
    settings.restoreStorage(storage, await settings.readStorage(storage));
    store.restoreStorage(storage, undefined);
    expect(store.findItem(id)).toMatchObject({ widgetSize: 'small', widgetConfig: changed });
  });
  it('keeps empty and populated layouts in their own storage scopes', async () => {
    const { adapter, storage, store, settings } = setup();
    expect(store.items.map(({ widgetType }) => widgetType)).toEqual([
      'weiboHot',
      'calendar',
      'clock',
      'calculator',
      'music',
      'radio',
    ]);
    for (const { id } of store.items) store.removeWidget(id);
    const pending = store.flush();
    await pending;
    store.restoreStorage(null, null);
    expect(store.items).toEqual([]);
    const second = new ScopedStorage(adapter, { ...storage.scope, userId: 'two' });
    settings.restoreStorage(second, await settings.readStorage(second));
    store.restoreStorage(second, undefined);
    expect(store.items).toHaveLength(6);
    settings.restoreStorage(storage, await settings.readStorage(storage));
    store.restoreStorage(storage, undefined);
    expect(store.items).toEqual([]);
  });

  it('moves multiple widgets, resizes at the right edge and undoes a removal', () => {
    const { store } = setup();
    const [weiboHot, calendar, clock, calculator] = store.items;
    expect(weiboHot?.position).toEqual({ col: 0, row: 0 });
    expect(store.moveWidget(calculator!.id, { col: 0, row: 0 })).toBe(true);
    expect(store.findItem(calculator!.id)?.position).toEqual({ col: 0, row: 0 });
    expect(store.findItem(weiboHot!.id)?.position).not.toEqual({ col: 0, row: 0 });
    expect(validatePageSlots(store.slots, CENTER_COLUMNS)).toBe(true);
    expect(store.items.map((item) => item.widgetType)).toEqual([
      'weiboHot',
      'calendar',
      'clock',
      'calculator',
      'music',
      'radio',
    ]);
    const added = store.addWidget('weather', 'medium', undefined, { col: 2, row: 0 });
    expect(added).toBeTruthy();
    expect(store.resizeWidget(added!, 'large')).toBe(true);
    expect(store.findItem(added!)?.position?.col).toBe(0);
    expect(validatePageSlots(store.slots, CENTER_COLUMNS)).toBe(true);
    store.removeWidget(added!);
    expect(store.rollback()).toBe(true);
    expect(store.findItem(added!)?.widgetSize).toBe('large');
  });

  it('upgrades the previous default widgets to the new default layout', async () => {
    const { store, storage, settings } = setup();
    const previous = {
      version: 1,
      items: [
        {
          id: 'widget-center-default-calendar',
          type: 'widget',
          title: 'Calendar',
          widgetType: 'calendar',
          widgetSize: 'medium',
          widgetConfig: { widgetType: 'calendar', variant: 'date' },
          position: { col: 0, row: 0 },
        },
        {
          id: 'widget-center-default-clock',
          type: 'widget',
          title: 'Clock',
          widgetType: 'clock',
          widgetSize: 'medium',
          widgetConfig: { widgetType: 'clock', timezone: '' },
          position: { col: 2, row: 0 },
        },
        {
          id: 'widget-center-default-weather',
          type: 'widget',
          title: 'Weather',
          widgetType: 'weather',
          widgetSize: 'large',
          widgetConfig: { widgetType: 'weather', city: '', unit: 'C' },
          position: { col: 0, row: 2 },
        },
      ],
    };
    await settings.writeExtra('widgetCenter', previous);
    store.restoreStorage(storage, undefined);
    expect(store.items.map(({ widgetType }) => widgetType)).toEqual([
      'weiboHot',
      'calendar',
      'clock',
      'calculator',
      'music',
      'radio',
    ]);
  });

  it('restores the entire layout when a new note cannot be persisted', async () => {
    const { adapter, store } = setup();
    const before = store.items;
    vi.spyOn(adapter, 'set').mockRejectedValue(new Error('storage full'));
    await expect(
      store.persistNotePlacement(() =>
        Boolean(
          store.addWidget(
            'stickyNote',
            'large',
            {
              widgetType: 'stickyNote',
              mode: 'single',
              noteId: 'd1111111-0000-4000-8000-000000000001',
            },
            { col: 0, row: 0 },
          ),
        ),
      ),
    ).rejects.toThrow();
    expect(store.items).toEqual(before);
    expect(store.rollback()).toBe(false);
  });

  it('restores and saves both legacy media sizes and their instance variants', async () => {
    const { store, storage, settings } = setup();
    await settings.writeExtra('widgetCenter', {
      version: 1,
      items: [
        {
          id: 'widget-center-radio',
          type: 'widget',
          widgetType: 'radio',
          widgetSize: 'mini',
          position: { col: 3, row: 0 },
          widgetConfig: { widgetType: 'radio', variant: 'artwork' },
        },
        {
          id: 'widget-center-music',
          type: 'widget',
          widgetType: 'music',
          widgetSize: 'mini',
          position: { col: 2, row: 0 },
          widgetConfig: { widgetType: 'music', variant: 'vinyl' },
        },
      ],
    });
    store.restoreStorage(storage, undefined);
    expect(store.items.map(({ widgetSize }) => widgetSize)).toEqual(['medium', 'medium']);
    expect(validatePageSlots(store.slots, CENTER_COLUMNS)).toBe(true);
    await store.flush();
    expect(settings.readExtra('widgetCenter')).toMatchObject({
      items: [{ widgetSize: 'medium' }, { widgetSize: 'medium' }],
    });
    store.restoreStorage(storage, undefined);
    expect(store.items.map(({ widgetConfig }) => widgetConfig)).toEqual([
      { widgetType: 'radio', variant: 'waveform' },
      { widgetType: 'music', variant: 'artwork' },
    ]);
  });

  it('keeps both medium music configurations independent through resize and restore', async () => {
    const { store, storage } = setup();
    const a = store.addWidget('music', 'medium', { widgetType: 'music', variant: 'daily' });
    const b = store.addWidget('music', 'medium', { widgetType: 'music', variant: 'artwork' });
    expect(a && b).toBeTruthy();
    expect(store.resizeWidget(b!, 'large')).toBe(true);
    await store.flush();
    store.restoreStorage(storage, null);
    expect(store.findItem(a!)?.widgetConfig).toMatchObject({ variant: 'daily' });
    expect(store.findItem(b!)?.widgetConfig).toMatchObject({ variant: 'vinyl' });
    expect(validatePageSlots(store.slots, CENTER_COLUMNS)).toBe(true);
  });
  it('scales four columns down to fit a narrow viewport', () => {
    const metrics = centerGridMetrics(
      { columnWidth: 80, rowHeight: 64, gap: 44, sideInset: 48 },
      268,
    );
    expect(metrics.columnWidth * 4 + metrics.gap * 3).toBe(268);
    expect(metrics.rowHeight / metrics.columnWidth).toBeCloseTo(64 / 80);
  });
});
