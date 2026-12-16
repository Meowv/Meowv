import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, expect, it, vi } from 'vitest';
import { ScopedStorage } from '@/core/storage/scopedStorage';
import { MemoryStorageAdapter } from '@/core/storage/storage';
import { APPS_APP_ID } from '@/domain/systemApps';
import { usePreferencesStore } from '@/features/preferences';
import { DOCK_DROP_PREFIX, dockPreviewPins } from '../composables/useDesktopDrag';
import { useDesktopStore } from './desktop';

const ids = Array.from({ length: 65 }, (_, i) => `link-${i}`);
const layout = {
  pages: [
    ids.map((id) => ({ id, type: 'link' as const, title: id, url: `https://example.test/${id}` })),
  ],
};
function storage(userId: string | null = null) {
  return new ScopedStorage(new MemoryStorageAdapter(), {
    serverOrigin: 'https://example.test',
    userId,
  });
}

beforeEach(() => setActivePinia(createPinia()));

it('caps new pins including App Center but still permits moving, removing, and replacing at capacity', async () => {
  const target = storage();
  const settings = usePreferencesStore();
  const desktop = useDesktopStore();
  settings.restoreStorage(target, { dockPins: { pins: [APPS_APP_ID, ...ids.slice(0, 62)] } });
  desktop.restoreStorage(target, { layout });
  expect(desktop.dockPins).toHaveLength(63);
  desktop.pinToDock('link-62');
  await desktop.flush();
  const full = desktop.dockPins;
  expect(full).toHaveLength(64);
  const write = vi.spyOn(settings, 'writeExtra');
  expect(desktop.pinToDock('link-63', 0)).toBe('full');
  expect(dockPreviewPins(full, 'link-63', false, DOCK_DROP_PREFIX + '0')).toBeNull();
  desktop.unpinFromDock(APPS_APP_ID);
  await desktop.flush();
  expect(desktop.dockPins).toBe(full);
  expect(write).not.toHaveBeenCalled();
  expect(await settings.writeExtra('dockPins', { pins: [...full, 'link-63'] })).toBe(false);
  desktop.pinToDock('link-62', 0);
  expect(desktop.dockPins).toEqual(dockPreviewPins(full, 'link-62', true, DOCK_DROP_PREFIX + '0'));
  desktop.unpinFromDock('link-1');
  desktop.pinToDock('link-63');
  await desktop.flush();

  setActivePinia(createPinia());
  const reloaded = usePreferencesStore();
  reloaded.restoreStorage(target, await reloaded.readStorage(target));
  const restored = useDesktopStore();
  restored.restoreStorage(target, { layout });
  expect(restored.dockPins).toEqual([
    'link-62',
    APPS_APP_ID,
    'link-0',
    ...ids.slice(2, 62),
    'link-63',
  ]);
  expect(restored.layout).toEqual(layout);
});

it('repairs legacy excess pins without replacing them with the default Dock', async () => {
  const target = storage();
  const settings = usePreferencesStore();
  const desktop = useDesktopStore();
  for (const pins of [ids, ids.slice(0, 64), [ids[0]!, ...ids, APPS_APP_ID]]) {
    await target.setJson('settings', { dockPins: { pins } });
    settings.restoreStorage(target, await settings.readStorage(target));
    desktop.restoreStorage(target, { layout });
    const expected = pins.includes(APPS_APP_ID)
      ? [...ids.slice(0, 63), APPS_APP_ID]
      : [APPS_APP_ID, ...ids.slice(0, 63)];
    expect(desktop.dockPins).toEqual(expected);
    await settings.setThemeColor('blue');
    expect(await target.getJson('settings')).toMatchObject({ dockPins: { pins: expected } });
  }
});

it('round-trips ordered Dock pins via the wire array, including legacy overflow on GET', async () => {
  const target = storage('one');
  const settings = usePreferencesStore();
  const desktop = useDesktopStore();
  settings.restoreStorage(target, null);
  desktop.restoreStorage(target, { layout });
  let cloud = {
    revision: 1,
    preferences: { dockPins: [APPS_APP_ID, ...ids] } as Record<string, unknown>,
  };
  const save = vi.fn(async (preferences: Record<string, unknown>, revision: number) => {
    cloud = { revision: revision + 1, preferences };
    return cloud;
  });
  settings.bindRemote(
    async () => cloud,
    save,
    () => true,
  );
  try {
    await settings.pullRemote();
    desktop.applySyncedShortcuts(target);
    expect(desktop.dockPins).toEqual([APPS_APP_ID, ...ids.slice(0, 63)]);
    expect(save).not.toHaveBeenCalled();
    desktop.pinToDock('link-0', 64);
    await desktop.flush();
    await settings.pullRemote();
    expect(cloud.preferences.dockPins).toEqual([APPS_APP_ID, ...ids.slice(1, 63), 'link-0']);
    await settings.pullRemote();
    desktop.applySyncedShortcuts(target);
    expect(desktop.dockPins).toEqual(cloud.preferences.dockPins);
  } finally {
    settings.stopRemote();
  }
});
