import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { createPinia } from 'pinia';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ref, shallowRef } from 'vue';
import { BOOT_RESULT_KEY, type BootstrapResult } from '@/contracts/boot';
import { useWindowsStore } from '@/app/windows/windows';
import { ApiClient, setApiClient } from '@/core/api/client';
import { ScopedStorage } from '@/core/storage/scopedStorage';
import { MemoryStorageAdapter } from '@/core/storage/storage';
import { useAuthStore } from '@/features/account';
import DesktopShell from './DesktopShell.vue';
import { useDesktopStore } from './stores/desktop';

const guide = '[data-desktop-starter-guide]';
const serverOrigin = 'https://meowv.example.test';
let wrapper: VueWrapper | undefined;

beforeEach(() => {
  setApiClient(new ApiClient({ baseUrl: '/api/v1/os' }));
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('prefers-reduced-motion'),
    addEventListener() {},
    removeEventListener() {},
  }));
});

afterEach(() => {
  wrapper?.unmount();
  wrapper = undefined;
  setApiClient(null);
  vi.unstubAllGlobals();
});

async function mountDesktop(scope: ScopedStorage, options: { storageError?: boolean } = {}) {
  const pinia = createPinia();
  if (scope.scope.userId) {
    useAuthStore(pinia).profile = {
      id: scope.scope.userId,
      email: 'person@example.test',
      avatarRevision: 0,
      hasCustomAvatar: false,
    };
  }
  const store = useDesktopStore(pinia);
  store.restoreStorage(scope, await store.readStorage(scope));
  const boot = {
    scopeReady: ref(true),
    scopeKey: ref(1),
    scopeStorage: shallowRef(scope),
    storageError: ref(!!options.storageError),
    storageStatus: ref(options.storageError ? 'unavailable' : 'available'),
    dispose() {},
  } satisfies BootstrapResult;
  wrapper = mount(DesktopShell, {
    attachTo: document.body,
    global: {
      plugins: [pinia],
      provide: { [BOOT_RESULT_KEY as symbol]: boot },
    },
  });
  await flushPromises();
  return { desktop: wrapper, windows: useWindowsStore(pinia), boot };
}

it('shows an optional guide without stealing focus, and skipping survives a new mount', async () => {
  const scope = new ScopedStorage(new MemoryStorageAdapter(), { serverOrigin, userId: null });
  const { desktop } = await mountDesktop(scope);
  expect(desktop.get(guide).element.tagName).toBe('ASIDE');
  expect(desktop.get(guide).attributes('aria-labelledby')).toBe('desktop-starter-guide-title');
  expect(document.activeElement).toBe(document.body);
  expect(desktop.get('[data-desktop-content]').attributes('inert')).toBeUndefined();
  expect(desktop.get(guide).text()).toContain('右键桌面空白处');
  const skip = desktop.get<HTMLButtonElement>(`${guide} header button`);
  skip.element.focus();
  expect(document.activeElement).toBe(skip.element);
  await skip.trigger('click');
  expect(desktop.find(guide).exists()).toBe(false);
  expect(document.activeElement).toBe(desktop.get('[data-desktop-root]').element);
  desktop.unmount();
  const reloaded = await mountDesktop(scope);
  expect(reloaded.desktop.find(guide).exists()).toBe(false);
});

it('opens each actual system app from the guide without blocking the desktop once closed', async () => {
  const scope = new ScopedStorage(new MemoryStorageAdapter(), { serverOrigin, userId: null });
  const { desktop, windows } = await mountDesktop(scope);
  for (const [label, id] of [
    ['打开应用程序', 'apps'],
    ['试试白板', 'whiteboard'],
    ['添加小组件', 'widgets'],
  ] as const) {
    const button = desktop
      .get(guide)
      .findAll('button')
      .find((candidate) => candidate.text() === label);
    expect(button).toBeDefined();
    await button!.trigger('click');
    expect(windows.isOpen(id)).toBe(true);
    expect(desktop.find(guide).exists()).toBe(false);
    windows.close(id);
    await flushPromises();
    expect(desktop.find(guide).exists()).toBe(true);
  }
});

it('does not show the guide for an existing layout, an account scope, or unavailable storage', async () => {
  const driver = new MemoryStorageAdapter();
  const guest = new ScopedStorage(driver, { serverOrigin, userId: null });
  const account = new ScopedStorage(driver, { serverOrigin, userId: 'account' });
  const existing = new ScopedStorage(driver, {
    serverOrigin: 'https://existing.example.test',
    userId: null,
  });
  await existing.setJson('layout', { layout: { pages: [[]] } });
  for (const [scope, storageError] of [
    [existing, false],
    [account, false],
    [guest, true],
  ] as const) {
    const { desktop } = await mountDesktop(scope, { storageError });
    expect(desktop.find(guide).exists()).toBe(false);
    desktop.unmount();
    wrapper = undefined;
  }
});
