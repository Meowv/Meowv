import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, expect, it, vi } from 'vitest';
import { ScopedStorage } from '@/core/storage/scopedStorage';
import { MemoryStorageAdapter } from '@/core/storage/storage';
import { THEME_COLORS, usePreferencesStore } from './store';

const tokenSource = readFileSync(resolve(process.cwd(), 'src/shared/styles/tokens.css'), 'utf8');

beforeEach(() => setActivePinia(createPinia()));

it('keeps the CSS accent token in sync with the default theme color', () => {
  const cssAccent = tokenSource.match(/^\s*--accent:\s*(#[0-9a-fA-F]{3,8})\s*;/m)?.[1];
  expect(cssAccent).toBeTruthy();
  expect(cssAccent!.toLowerCase()).toBe(THEME_COLORS.green.toLowerCase());
});

it('keeps primary button text readable for every accent in both appearances', () => {
  const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  function luminance(channels: number[]) {
    const [r, g, b] = channels.map((v) => {
      const c = v / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
  }
  const mixes = [
    ...tokenSource.matchAll(/color-mix\(in srgb, var\(--accent\) (\d+)%, (#[a-f0-9]{6})\)/g),
  ];
  expect(mixes).toHaveLength(2);
  expect(tokenSource).toContain('--meowv-os-accent-ink: light-dark(#fff, #111827)');
  for (const accent of Object.values(THEME_COLORS)) {
    mixes.forEach(([, percent, base], mode) => {
      const ratio = Number(percent) / 100;
      const channels = rgb(base!);
      const bg = luminance(rgb(accent).map((v, i) => v * ratio + channels[i]! * (1 - ratio)));
      const fg = luminance(rgb(mode === 0 ? '#ffffff' : '#111827'));
      expect((Math.max(bg, fg) + 0.05) / (Math.min(bg, fg) + 0.05), accent).toBeGreaterThanOrEqual(
        4.5,
      );
    });
  }
});

it('stores both ends of the Dock size range', async () => {
  const { settings, target } = setupStorage();
  for (const size of [24, 32]) {
    await settings.setDock('dockSize', size);
    settings.restoreStorage(target, await settings.readStorage(target));
    expect(settings.dock.dockSize).toBe(size);
  }
  settings.restoreStorage(target, { dockSize: 96 });
  expect(settings.dock.dockSize).toBe(32);
});

it('retains the stronger Dock magnification after reloading settings', async () => {
  const { settings, target } = setupStorage();
  expect(settings.dock.dockMagnification).toBe(1.8);
  settings.previewDock({ dockMagnification: 2.5 });
  expect(settings.previewingDockMagnification).toBe(true);
  await settings.setDock('dockMagnification', 2.5);
  settings.clearDockPreview('dockMagnification', 2.5);
  settings.restoreStorage(target, await settings.readStorage(target));
  expect(settings.previewingDockMagnification).toBe(false);
  expect(settings.dock.dockMagnification).toBe(2.5);
});

it('defaults to green and restores the selected theme from local storage', async () => {
  const { settings, target } = setupStorage();
  expect(settings.themeColor).toBe('green');
  await settings.setThemeColor('purple');
  settings.restoreStorage(target, await settings.readStorage(target));
  expect(settings.themeColor).toBe('purple');
});

it('syncs appearance and theme color with remote preferences', async () => {
  const { settings, target } = setupStorage('account');
  expect(settings.appearance).toBe('system');
  const remote = vi.fn(async (preferences: Record<string, unknown>) => ({
    revision: 1,
    preferences,
  }));
  settings.bindRemote(
    async () => ({ revision: 0, preferences: {} }),
    remote,
    () => true,
  );

  await Promise.all([settings.setAppearance('dark'), settings.setThemeColor('yellow')]);
  expect(await settings.pullRemote()).toBe(true);
  expect(remote).toHaveBeenCalledOnce();
  expect(remote.mock.calls[0]?.[0]).toMatchObject({ appearance: 'dark', themeColor: 'yellow' });
  settings.stopRemote();

  settings.bindRemote(
    async () => ({
      revision: 2,
      preferences: { appearance: 'light', themeColor: 'purple' },
    }),
    async () => ({ revision: 2, preferences: {} }),
    () => true,
  );
  expect(await settings.pullRemote()).toBe(true);
  settings.stopRemote();
  settings.restoreStorage(target, await settings.readStorage(target));
  expect(settings.appearance).toBe('light');
  expect(settings.themeColor).toBe('purple');

  settings.restoreStorage(target, {
    appearance: 'unknown' as never,
    themeColor: 'unknown' as never,
  });
  expect(settings.appearance).toBe('system');
  expect(settings.themeColor).toBe('green');
});

it('starts without automatic locking and preserves an existing chosen interval', () => {
  const settings = usePreferencesStore();
  settings.restoreStorage(null, null);
  expect(settings.lockIdleTimeout).toBe(0);
  expect(settings.holdSpaceToLock).toBe(false);

  settings.restoreStorage(null, { lockIdleTimeout: 900, holdSpaceToLock: true, language: 'zh' });
  expect(settings.lockIdleTimeout).toBe(900);
  expect(settings.holdSpaceToLock).toBe(true);
  expect(settings.language).toBe('zh');

  // 旧数据仍可能含有不支持的语言；必须回退到中文。
  settings.restoreStorage(null, { lockIdleTimeout: 300, language: 'fr' as never });
  expect(settings.lockIdleTimeout).toBe(300);
  expect(settings.language).toBe('zh');
});

it('syncs holdSpaceToLock with remote preferences', async () => {
  const { settings } = setupStorage('account');
  const remote = vi.fn(async (preferences: Record<string, unknown>) => ({
    revision: 1,
    preferences,
  }));
  settings.bindRemote(
    async () => ({ revision: 0, preferences: {} }),
    remote,
    () => true,
  );
  await settings.setHoldSpaceToLock(true);
  expect(await settings.pullRemote()).toBe(true);
  expect(remote.mock.calls[0]?.[0]).toMatchObject({ holdSpaceToLock: true });
  settings.stopRemote();
});

it('syncs the lock-screen avatar switch with remote preferences', async () => {
  const { settings, target } = setupStorage('account');
  expect(settings.lockScreenAvatar).toBe(false);

  const remote = vi.fn(async (preferences: Record<string, unknown>) => ({
    revision: 1,
    preferences,
  }));
  settings.bindRemote(
    async () => ({ revision: 0, preferences: {} }),
    remote,
    () => true,
  );

  await settings.setLockScreenAvatar(true);
  expect(await settings.pullRemote()).toBe(true);
  expect(remote).toHaveBeenCalledOnce();
  expect(remote.mock.calls[0]?.[0]).toMatchObject({ lockScreenAvatar: true });
  settings.stopRemote();

  settings.bindRemote(
    async () => ({ revision: 2, preferences: { lockScreenAvatar: false } }),
    async () => ({ revision: 2, preferences: {} }),
    () => true,
  );
  expect(await settings.pullRemote()).toBe(true);
  settings.stopRemote();
  expect(settings.lockScreenAvatar).toBe(false);

  settings.restoreStorage(target, { lockScreenAvatar: 'yes' as never });
  expect(settings.lockScreenAvatar).toBe(false);
});

it('persists and syncs the display name and lock-screen name switch', async () => {
  const { settings, target } = setupStorage('account');
  expect(settings.displayName).toBe('');
  expect(settings.lockScreenName).toBe(false);

  const remote = vi.fn(async (preferences: Record<string, unknown>) => ({
    revision: 1,
    preferences,
  }));
  settings.bindRemote(
    async () => ({ revision: 0, preferences: {} }),
    remote,
    () => true,
  );
  await settings.setDisplayName('  星哥  ');
  await settings.setLockScreenName(true);
  expect(await settings.pullRemote()).toBe(true);
  expect(remote).toHaveBeenCalledOnce();
  expect(remote.mock.calls[0]?.[0]).toMatchObject({ displayName: '星哥', lockScreenName: true });
  settings.stopRemote();

  settings.restoreStorage(target, await settings.readStorage(target));
  expect(settings.displayName).toBe('星哥');
  expect(settings.lockScreenName).toBe(true);

  settings.bindRemote(
    async () => ({
      revision: 2,
      preferences: { displayName: '阿喵', lockScreenName: false },
    }),
    async () => ({ revision: 2, preferences: {} }),
    () => true,
  );
  expect(await settings.pullRemote()).toBe(true);
  settings.stopRemote();
  expect(settings.displayName).toBe('阿喵');
  expect(settings.lockScreenName).toBe(false);

  settings.restoreStorage(target, { displayName: 'x'.repeat(25), lockScreenName: 'yes' as never });
  expect(settings.displayName).toBe('');
  expect(settings.lockScreenName).toBe(false);
});

it('synchronizes the time zone and falls back to following the system', async () => {
  const { settings, target } = setupStorage('account');
  expect(settings.timeZone).toBe('');

  const remote = vi.fn(async (preferences: Record<string, unknown>, revision: number) => ({
    revision: revision + 1,
    preferences,
  }));
  settings.bindRemote(
    async () => ({ revision: 0, preferences: {} }),
    remote,
    () => true,
  );

  await settings.setTimeZone('Asia/Tokyo');
  expect(settings.timeZone).toBe('Asia/Tokyo');
  await settings.pullRemote();
  expect(remote).toHaveBeenCalledWith(
    expect.objectContaining({ timeZone: 'Asia/Tokyo' }),
    0,
    expect.any(AbortSignal),
  );

  settings.restoreStorage(target, await settings.readStorage(target));
  expect(settings.timeZone).toBe('Asia/Tokyo');

  // 空值表示「跟随系统」；浏览器不认识的时区同样回落，而不是存进去。
  await settings.setTimeZone('');
  expect(settings.timeZone).toBe('');
  await settings.setTimeZone('Mars/Olympus');
  expect(settings.timeZone).toBe('');
  settings.stopRemote();
});

it('restores English after local reload and switches back to Chinese', async () => {
  const { settings, target } = setupStorage();
  await settings.setLanguage('en');
  const saved = await settings.readStorage(target);
  expect(saved?.language).toBe('en');
  settings.restoreStorage(target, saved);
  expect(settings.t('common.language')).toBe('Language');
  await settings.setLanguage('zh');
  expect(settings.t('common.language')).toBe('语言');
});
it('defaults to Chinese and applies English from remote preferences', async () => {
  const settings = usePreferencesStore();
  settings.restoreStorage(null, null);
  expect(settings.language).toBe('zh');

  settings.bindRemote(
    async () => ({ revision: 1, preferences: { language: 'en' } }),
    async () => ({ revision: 1, preferences: {} }),
    () => true,
  );
  expect(await settings.pullRemote()).toBe(true);
  expect(settings.language).toBe('en');
  expect(settings.t('common.language')).toBe('Language');
});

it('keeps the current theme color if browser storage rejects the replacement', async () => {
  const settings = usePreferencesStore();
  const storage = new MemoryStorageAdapter();
  const target = new ScopedStorage(storage, {
    serverOrigin: 'https://meowv-os.example',
    userId: null,
  });
  settings.restoreStorage(target, { themeColor: 'green' });
  const remote = vi.fn();
  settings.bindRemote(
    async () => ({ revision: 0, preferences: {} }),
    remote,
    () => true,
  );
  vi.spyOn(storage, 'set').mockRejectedValueOnce(
    new DOMException('Quota reached', 'QuotaExceededError'),
  );

  await expect(settings.setThemeColor('red')).rejects.toThrow('Quota reached');
  expect(settings.themeColor).toBe('green');
  expect(remote).not.toHaveBeenCalled();
});

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

function setupStorage(userId: string | null = null) {
  const adapter = new MemoryStorageAdapter();
  const target = new ScopedStorage(adapter, { serverOrigin: 'https://meowv-os.example', userId });
  const settings = usePreferencesStore();
  settings.restoreStorage(target, { themeColor: 'green' });
  return { settings, adapter, target };
}

it('serializes theme and general preference writes without losing either change', async () => {
  const { settings, adapter, target } = setupStorage();
  const gate = deferred<void>();
  const originalSet = adapter.set.bind(adapter);
  vi.spyOn(adapter, 'set').mockImplementationOnce(async (key, value) => {
    await gate.promise;
    await originalSet(key, value);
  });

  const theme = settings.setThemeColor('red');
  await vi.waitFor(() => expect(adapter.set).toHaveBeenCalledTimes(1));
  const language = settings.setLanguage('zh');
  expect(settings.themeColor).toBe('green');
  gate.resolve();
  await Promise.all([theme, language]);

  expect(await target.getJson('settings')).toMatchObject({
    language: 'zh',
    themeColor: 'red',
  });
  expect(settings.language).toBe('zh');
  expect(settings.themeColor).toBe('red');
});

it('recovers the write queue after a rejected theme write while keeping later settings', async () => {
  const { settings, adapter, target } = setupStorage();
  vi.spyOn(adapter, 'set').mockRejectedValueOnce(new Error('No space'));
  const theme = settings.setThemeColor('red');
  const language = settings.setLanguage('zh');
  await expect(theme).rejects.toThrow('No space');
  await language;
  expect(await target.getJson('settings')).toMatchObject({
    language: 'zh',
    themeColor: 'green',
  });
});

it('finishes an in-flight write in its original account without changing the new account', async () => {
  const { settings, adapter, target } = setupStorage('account-a');
  const gate = deferred<void>();
  const originalSet = adapter.set.bind(adapter);
  vi.spyOn(adapter, 'set').mockImplementationOnce(async (key, value) => {
    await gate.promise;
    await originalSet(key, value);
  });
  const remote = vi.fn();
  settings.bindRemote(
    async () => ({ revision: 0, preferences: {} }),
    remote,
    () => true,
  );
  const theme = settings.setThemeColor('red');
  await vi.waitFor(() => expect(adapter.set).toHaveBeenCalledTimes(1));
  settings.stopRemote();
  const other = new ScopedStorage(adapter, { ...target.scope, userId: 'account-b' });
  settings.restoreStorage(other, { language: 'zh', themeColor: 'blue' });
  gate.resolve();
  await theme;
  expect(settings.themeColor).toBe('blue');
  expect(settings.language).toBe('zh');
  expect(await target.getJson('settings')).toMatchObject({ themeColor: 'red' });
  expect(await other.getJson('settings')).toBeNull();
  expect(remote).not.toHaveBeenCalled();
});

it('retries offline preferences from storage and saves against the confirmed revision', async () => {
  const { settings, target } = setupStorage('account');
  const cloud = { preferences: { linkOpenMode: 'new-tab' }, revision: 2 };
  const save = vi.fn(async () => {
    throw new Error('offline');
  });
  settings.bindRemote(
    async () => cloud,
    save,
    () => true,
  );
  await settings.pullRemote();
  await settings.setLinkOpenMode('same-tab');
  expect(await settings.pullRemote()).toBe(false);
  const saved = await settings.readStorage(target);
  expect(saved?.pendingPreferenceKeys).toEqual(['linkOpenMode']);
  settings.stopRemote();
  settings.restoreStorage(target, saved);
  const retry = vi.fn(async () => ({ revision: 3, preferences: { linkOpenMode: 'same-tab' } }));
  settings.bindRemote(
    async () => cloud,
    retry,
    () => true,
  );
  expect(await settings.pullRemote()).toBe(true);
  expect(retry).toHaveBeenCalledWith(
    expect.objectContaining({ linkOpenMode: 'same-tab' }),
    2,
    expect.any(AbortSignal),
  );
  expect((await settings.readStorage(target))?.pendingPreferenceKeys).toEqual([]);
  settings.stopRemote();
});

it('requires a choice when both sides edited preferences', async () => {
  const { settings } = setupStorage('account');
  let cloud = { preferences: { lockIdleTimeout: 600 }, revision: 1 };
  const save = vi.fn(async () => ({ revision: 3, preferences: { lockIdleTimeout: 300 } }));
  settings.bindRemote(
    async () => cloud,
    save,
    () => true,
  );
  await settings.pullRemote();
  await settings.setLockIdleTimeout(300);
  cloud = { preferences: { lockIdleTimeout: 900 }, revision: 2 };
  expect(await settings.pullRemote()).toBe(false);
  expect(settings.preferenceConflict).toEqual(cloud);
  expect(save).not.toHaveBeenCalled();
  expect(await settings.resolvePreferences(true)).toBe(true);
  expect(save).toHaveBeenCalledWith(
    expect.objectContaining({ lockIdleTimeout: 300 }),
    2,
    expect.any(AbortSignal),
  );
  expect(settings.preferenceConflict).toBeNull();
  settings.stopRemote();
});

it('keeps an edit made during an acknowledged preference write queued at the new revision', async () => {
  const { settings, target } = setupStorage('account');
  let cloud = { revision: 0, preferences: {} as Record<string, unknown> };
  const gate = deferred<{ revision: number; preferences: Record<string, unknown> }>();
  const save = vi.fn(() => gate.promise);
  settings.bindRemote(
    async () => cloud,
    save,
    () => true,
  );
  await settings.setLockIdleTimeout(300);
  const pending = settings.pullRemote();
  await vi.waitFor(() => expect(save).toHaveBeenCalledOnce());
  await settings.setLockIdleTimeout(900);
  cloud = { revision: 1, preferences: { lockIdleTimeout: 300 } };
  gate.resolve(cloud);
  expect(await pending).toBe(true);
  expect(settings.lockIdleTimeout).toBe(900);
  expect(await target.getJson('settings')).toMatchObject({
    revision: 1,
    pendingPreferenceKeys: ['lockIdleTimeout'],
  });
  settings.stopRemote();
});

it('applies defaults when the user explicitly chooses an empty cloud preference document', async () => {
  const { settings } = setupStorage('account');
  settings.bindRemote(
    async () => ({ revision: 1, preferences: {} }),
    async () => ({ revision: 2, preferences: {} }),
    () => true,
  );
  await settings.setLockIdleTimeout(300);
  await settings.pullRemote();
  expect(settings.preferenceConflict).not.toBeNull();
  expect(await settings.resolvePreferences(false)).toBe(true);
  expect(settings.lockIdleTimeout).toBe(0);
  settings.stopRemote();
});

it('syncs new Dock and Stage preferences and keeps existing local Stage preferences', async () => {
  const { settings, target } = setupStorage('stage-user');
  expect(settings.stageManager).toBe(false);
  expect(settings.stageAutoHide).toBe(false);
  await Promise.all([settings.setStageManager(true), settings.setStageAutoHide(true)]);
  expect(settings.stageManager).toBe(true);
  expect(settings.stageAutoHide).toBe(true);
  settings.restoreStorage(target, await settings.readStorage(target));
  expect(settings.stageManager).toBe(true);
  expect(settings.stageAutoHide).toBe(true);
  const savedRemote: Record<string, unknown>[] = [];
  let revision = 0;
  let remote: Record<string, unknown> = { language: 'zh', lockIdleTimeout: 300 };
  settings.bindRemote(
    async () => ({ revision, preferences: remote }),
    async (preferences) => {
      savedRemote.push(preferences);
      remote = preferences;
      return { revision: ++revision, preferences };
    },
    () => true,
  );
  await settings.pullRemote();
  expect(settings.stageManager).toBe(true);
  expect(settings.stageAutoHide).toBe(true);
  await settings.setDock('dockSize', 28);
  expect(await settings.pullRemote()).toBe(true);
  expect(savedRemote).toContainEqual(
    expect.objectContaining({ stageManager: true, stageAutoHide: true, dockSize: 28 }),
  );
  settings.stopRemote();
  settings.restoreStorage(null, null);
  expect(settings.stageManager).toBe(false);
  expect(settings.stageAutoHide).toBe(false);
  expect(settings.dock.dockSize).toBe(32);
});

it('merges preferences when each side edited a different field', async () => {
  const { settings } = setupStorage('account');
  let cloud = { revision: 1, preferences: { lockIdleTimeout: 600, themeColor: 'green' } };
  const save = vi.fn(async () => ({
    revision: 2,
    preferences: { lockIdleTimeout: 900, themeColor: 'purple' },
  }));
  settings.bindRemote(
    async () => cloud,
    save,
    () => true,
  );

  await settings.pullRemote();
  await settings.setThemeColor('purple');

  // 远端只改了锁屏超时，本地只改了主题色：应自动合并而不是提示冲突。
  cloud = { revision: 2, preferences: { lockIdleTimeout: 900, themeColor: 'green' } };
  expect(await settings.pullRemote()).toBe(true);

  expect(settings.preferenceConflict).toBeNull();
  expect(settings.themeColor).toBe('purple');
  expect(settings.lockIdleTimeout).toBe(900);
  expect(save).toHaveBeenCalledWith(
    expect.objectContaining({ lockIdleTimeout: 900, themeColor: 'purple' }),
    2,
    expect.any(AbortSignal),
  );
  settings.stopRemote();
});

it('syncs structured preferences and drops invalid remote values', async () => {
  const { settings } = setupStorage('account');
  let cloud = { revision: 0, preferences: {} as Record<string, unknown> };
  const save = vi.fn(async (preferences: Record<string, unknown>, revision: number) => {
    cloud = { revision: revision + 1, preferences };
    return cloud;
  });
  settings.bindRemote(
    async () => cloud,
    save,
    () => true,
  );

  await settings.writeExtra('dockPins', { pins: ['first'] });
  expect(await settings.pullRemote()).toBe(true);
  expect(save).toHaveBeenCalledWith(
    expect.objectContaining({ dockPins: ['first'] }),
    0,
    expect.any(AbortSignal),
  );

  expect(await settings.pullRemote()).toBe(true);
  expect(settings.readExtra('dockPins')).toEqual({ pins: ['first'] });

  cloud = {
    revision: 1,
    preferences: { dockPins: 'bad', appOrder: ['app-calculator'], themeColor: 'purple' },
  };
  expect(await settings.pullRemote()).toBe(true);
  expect(settings.readExtra('dockPins')).toBeUndefined();
  expect(settings.readExtra('appOrder')).toEqual(['app-calculator']);
  expect(settings.themeColor).toBe('purple');

  await settings.writeExtra('appOrder', ['app-weather']);
  cloud = { revision: 2, preferences: { appOrder: ['app-clock'] } };
  expect(await settings.pullRemote()).toBe(true);
  expect(save).toHaveBeenCalledWith(
    expect.objectContaining({ appOrder: ['app-weather'] }),
    2,
    expect.any(AbortSignal),
  );
  settings.stopRemote();
});

it('merges wooden fish counts when both sides changed', async () => {
  const { settings } = setupStorage('account');
  let cloud = { revision: 0, preferences: {} as Record<string, unknown> };
  const save = vi.fn(async (preferences: Record<string, unknown>, revision: number) => {
    cloud = { revision: revision + 1, preferences };
    return cloud;
  });
  settings.bindRemote(
    async () => cloud,
    save,
    () => true,
  );

  const first = { version: 1, total: 100, days: { '2026-12-21': 4 }, muted: [] };
  await settings.writeExtra('woodenFish', first);
  expect(await settings.pullRemote()).toBe(true);
  expect(save).toHaveBeenLastCalledWith(
    expect.objectContaining({ woodenFish: first }),
    0,
    expect.any(AbortSignal),
  );

  await settings.writeExtra('woodenFish', {
    version: 1,
    total: 120,
    days: { '2026-12-21': 6 },
    muted: [],
  });
  cloud = {
    revision: 2,
    preferences: {
      woodenFish: { version: 1, total: 150, days: { '2026-12-21': 9 }, muted: ['desktop:a'] },
    },
  };
  expect(await settings.pullRemote()).toBe(true);
  expect(save).toHaveBeenLastCalledWith(
    expect.objectContaining({
      woodenFish: { version: 1, total: 150, days: { '2026-12-21': 9 }, muted: ['desktop:a'] },
    }),
    2,
    expect.any(AbortSignal),
  );
  expect(settings.readExtra('woodenFish')).toEqual({
    version: 1,
    total: 150,
    days: { '2026-12-21': 9 },
    muted: ['desktop:a'],
  });
  settings.stopRemote();
});

it('keeps the desktop scroll direction local and restores it across reloads', async () => {
  const { settings, target } = setupStorage();
  expect(settings.desktopScrollDirection).toBe('horizontal');
  expect(await settings.setDesktopScrollDirection('vertical')).toBe(true);
  settings.restoreStorage(target, await settings.readStorage(target));
  expect(settings.desktopScrollDirection).toBe('vertical');

  settings.restoreStorage(target, { desktopScrollDirection: 'diagonal' as never });
  expect(settings.desktopScrollDirection).toBe('horizontal');
  settings.restoreStorage(target, null);
  expect(settings.desktopScrollDirection).toBe('horizontal');
});

it('never syncs the desktop scroll direction with remote preferences', async () => {
  const { settings, target } = setupStorage('account');
  const remote = vi.fn(async (preferences: Record<string, unknown>) => ({
    revision: 1,
    preferences,
  }));
  settings.bindRemote(
    async () => ({ revision: 0, preferences: {} }),
    remote,
    () => true,
  );

  await settings.setDesktopScrollDirection('vertical');
  expect(settings.preferencePending).toBe(false);

  expect(await settings.pullRemote()).toBe(true);
  for (const call of remote.mock.calls) {
    expect(call[0]).not.toHaveProperty('desktopScrollDirection');
  }
  settings.stopRemote();

  // 远端拉取重写本地存储时不能把方向带回默认值。
  settings.restoreStorage(target, await settings.readStorage(target));
  expect(settings.desktopScrollDirection).toBe('vertical');
});

it('keeps the desktop scroll direction out of other account scopes', async () => {
  const { settings, adapter, target } = setupStorage('account-a');
  await settings.setDesktopScrollDirection('vertical');
  expect(await target.getJson('settings')).toMatchObject({ desktopScrollDirection: 'vertical' });

  const other = new ScopedStorage(adapter, { ...target.scope, userId: 'account-b' });
  settings.restoreStorage(other, await settings.readStorage(other));
  expect(settings.desktopScrollDirection).toBe('horizontal');

  settings.restoreStorage(target, await settings.readStorage(target));
  expect(settings.desktopScrollDirection).toBe('vertical');
});

it('treats a partial 200 response as the baseline without confirming a rejected edit', async () => {
  const { settings, target } = setupStorage('account');
  let cloud = {
    revision: 5,
    preferences: { appOrder: ['app-chat'], stageManager: true, futureField: true } as Record<
      string,
      unknown
    >,
  };
  const save = vi.fn(async (_preferences: Record<string, unknown>) => {
    cloud = { revision: 6, preferences: { appearance: 'dark', futureField: true } };
    return cloud;
  });
  settings.bindRemote(
    async () => cloud,
    save,
    () => true,
  );
  await settings.pullRemote();
  await settings.setAppearance('dark');
  await settings.setThemeColor('purple');
  expect(await settings.pullRemote()).toBe(false);
  expect(save.mock.calls[0]?.[0]).toMatchObject({ futureField: true });
  expect(settings.preferenceError).toBe(true);
  expect(settings.themeColor).toBe('purple');
  expect(settings.readExtra('appOrder')).toBeUndefined();
  expect(settings.stageManager).toBe(false);
  const persisted = await settings.readStorage(target);
  expect(persisted?.syncedPreferences).toEqual(cloud.preferences);
  expect(persisted?.pendingPreferenceKeys).toEqual(['themeColor']);
  expect(persisted?.revision).toBe(6);
  settings.stopRemote();
  settings.restoreStorage(target, persisted);
  settings.bindRemote(
    async () => cloud,
    async (preferences, revision) => {
      expect(preferences).not.toHaveProperty('appOrder');
      expect(revision).toBe(6);
      return (cloud = { revision: 7, preferences });
    },
    () => true,
  );
  expect(await settings.pullRemote()).toBe(true);
  expect(await settings.pullRemote()).toBe(true);
  expect(settings.themeColor).toBe('purple');
  expect(settings.preferencePending).toBe(false);
  settings.stopRemote();
});

it('never queues guest edits or uploads them on a later login', async () => {
  const { settings, adapter, target } = setupStorage();
  const save = vi.fn();
  settings.bindRemote(
    async () => ({ revision: 1, preferences: {} }),
    save,
    () => false,
  );
  await settings.setThemeColor('orange');
  expect((await settings.readStorage(target))?.pendingPreferenceKeys).toEqual([]);
  const account = new ScopedStorage(adapter, { ...target.scope, userId: 'account' });
  settings.restoreStorage(account, await settings.readStorage(account));
  settings.bindRemote(
    async () => ({ revision: 1, preferences: {} }),
    save,
    () => true,
  );
  await settings.pullRemote();
  expect(settings.themeColor).toBe('green');
  expect(save).not.toHaveBeenCalled();
  settings.stopRemote();
});

it('keeps type choices on the current device across pulls and strips remote lookalikes', async () => {
  const { settings, target, adapter } = setupStorage('alice');
  await settings.setUiTextSize('large');
  await settings.setUiFont('inter');
  expect(settings.preferencePending).toBe(false);
  const save = vi.fn(async (preferences: Record<string, unknown>) => ({
    preferences,
    revision: 2,
  }));
  settings.bindRemote(
    async () => ({
      revision: 1,
      preferences: { uiFont: 'harmony', uiTextSize: 'small', appearance: 'dark', other: 'keep' },
    }),
    save,
    () => true,
  );
  await settings.pullRemote();
  expect(settings.appearance).toBe('dark');
  await settings.setThemeColor('yellow');
  await settings.pullRemote();
  expect(save).toHaveBeenCalledOnce();
  const sent = save.mock.calls[0]![0];
  expect(sent).toHaveProperty('other', 'keep');
  expect(sent).not.toHaveProperty('uiTextSize');
  expect(sent).not.toHaveProperty('uiFont');
  settings.stopRemote();
  const guest = new ScopedStorage(adapter, { ...target.scope, userId: null });
  settings.restoreStorage(guest, await settings.readStorage(guest));
  expect(settings.uiTextSize).toBe('default');
  expect(settings.uiFont).toBe('system');
  settings.restoreStorage(target, await settings.readStorage(target));
  expect(settings.uiTextSize).toBe('large');
  expect(settings.uiFont).toBe('inter');
  await settings.setUiTextSize('default');
  expect(settings.uiFont).toBe('inter');
  await settings.setUiFont('system');
  expect(await target.getJson('settings')).toMatchObject({
    uiTextSize: 'default',
    uiFont: 'system',
    themeColor: 'yellow',
  });
});

it('previews the latest size and rolls back only a failed current write', async () => {
  const { settings, target, adapter } = setupStorage();
  const writes = vi.spyOn(adapter, 'set').mockRejectedValueOnce(new Error('full'));
  const first = settings.setUiTextSize('small');
  const latest = settings.setUiTextSize('large');
  expect(settings.uiTextSize).toBe('large');
  await expect(first).resolves.toBe(false);
  expect(settings.uiTextSize).toBe('large');
  await latest;
  writes.mockRejectedValueOnce(new Error('full'));
  const failed = settings.setUiTextSize('default');
  expect(settings.uiTextSize).toBe('default');
  await expect(failed).rejects.toThrow('full');
  expect(settings.uiTextSize).toBe('large');
  await settings.setThemeColor('blue');
  expect(await target.getJson('settings')).toMatchObject({ uiTextSize: 'large' });
});

it('ignores invalid local type preferences and discards previews when switching users', async () => {
  const { settings, adapter, target } = setupStorage('alice');
  settings.restoreStorage(target, { uiTextSize: 'huge' as never, uiFont: 'invalid' as never });
  expect(settings.uiTextSize).toBe('default');
  expect(settings.uiFont).toBe('system');
  const pending = settings.setUiTextSize('large');
  settings.stopRemote();
  settings.restoreStorage(new ScopedStorage(adapter, { ...target.scope, userId: 'bob' }), null);
  await pending;
  expect(settings.uiTextSize).toBe('default');
});
