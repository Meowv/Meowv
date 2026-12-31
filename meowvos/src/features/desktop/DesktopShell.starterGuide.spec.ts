import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { createPinia } from 'pinia';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ref, shallowRef } from 'vue';
import { BOOT_RESULT_KEY, type BootstrapResult } from '@/contracts/boot';
import { launcherApps } from '@/app/registry';
import { useWindowsStore } from '@/app/windows/windows';
import { ApiClient, setApiClient } from '@/core/api/client';
import { ScopedStorage } from '@/core/storage/scopedStorage';
import { MemoryStorageAdapter } from '@/core/storage/storage';
import { useAuthStore } from '@/features/account';
import { clearToasts, toastItems } from '@/shared/composables/useToast';
import DesktopShell from './DesktopShell.vue';
import { useDesktopStore } from './stores/desktop';

const guide = '[data-desktop-starter-guide]';
const apps = '[data-dock-item="app-apps"]';
const calculator = '[data-app-id="app-calculator"]';
const minimize = '[data-window-id="calculator"] [data-window-minimize]';
const restore = '[data-dock-window="calculator"]';
const guideKey = 'desktop-starter-guide-v1';
const serverOrigin = 'https://meowv.example.test';
let wrapper: VueWrapper | undefined;

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, 'getClientRects').mockImplementation(function (
    this: HTMLElement,
  ) {
    // JSDOM 没有布局；只模拟引导需要定位的真实按钮。
    const rect = new DOMRect(150, 320, 48, 48);
    const boxes = this.matches([apps, calculator, minimize, restore].join(',')) ? [rect] : [];
    return Object.assign(boxes, { item: (index: number) => boxes[index] ?? null });
  });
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
  clearToasts();
  vi.restoreAllMocks();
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
  return { desktop: wrapper, store, windows: useWindowsStore(pinia), boot };
}

it('shows an optional guide without stealing focus, and skipping survives a new mount', async () => {
  const scope = new ScopedStorage(new MemoryStorageAdapter(), { serverOrigin, userId: null });
  const { desktop } = await mountDesktop(scope);
  expect(desktop.get(guide).element.tagName).toBe('ASIDE');
  expect(desktop.get(guide).attributes('aria-labelledby')).toBe('desktop-starter-guide-title');
  expect(document.activeElement).toBe(document.body);
  expect(desktop.get('[data-desktop-content]').attributes('inert')).toBeUndefined();
  expect(desktop.get(guide).text()).toContain('你好Hello');
  const menuBar = desktop.get('[data-system-menu-bar]');
  expect(menuBar.attributes('inert')).toBeDefined();
  await menuBar.get('[aria-label="MeowvOS 系统菜单"]').trigger('click');
  expect(desktop.find(guide).exists()).toBe(true);
  expect(document.querySelector('[role="menu"]')).toBeNull();
  const skip = desktop.get<HTMLButtonElement>(guide + ' .skip');
  skip.element.focus();
  expect(document.activeElement).toBe(skip.element);
  await skip.trigger('click');
  expect(menuBar.attributes('inert')).toBeUndefined();
  expect(desktop.find(guide).exists()).toBe(false);
  expect(document.activeElement).toBe(desktop.get('[data-desktop-root]').element);
  expect(desktop.get(apps).attributes('aria-describedby')).toBeUndefined();
  expect(await scope.get(guideKey)).toBe('dismissed');
  desktop.unmount();
  const reloaded = await mountDesktop(scope);
  expect(reloaded.desktop.find(guide).exists()).toBe(false);
});

async function practice(desktop: VueWrapper) {
  await desktop.get(guide + ' nav button:last-child').trigger('click');
  const button = async (label: string) => {
    const item = await vi.waitFor(() => {
      const found = desktop
        .findAll('[data-window-id="guide"] button')
        .find((b) => b.text().includes(label));
      expect(found).toBeDefined();
      return found!;
    });
    await item.trigger('click');
  };
  await button('认识桌面');
  await button('练习窗口操作');
  await flushPromises();
}

it('resumes a paused task and keeps skipped steps out of achievements', async () => {
  const scope = new ScopedStorage(new MemoryStorageAdapter(), { serverOrigin, userId: null });
  const { desktop, store, boot } = await mountDesktop(scope);
  await desktop.get(guide + ' nav .primary').trigger('click');
  expect(desktop.get(guide).text()).toContain('认识桌面');
  expect(desktop.get('[data-system-menu-bar]').attributes('inert')).toBeUndefined();
  await desktop.get(guide + ' nav .primary').trigger('click');
  expect(desktop.get(guide).text()).toContain('换一张');
  await desktop.get(guide + ' nav button:nth-child(2)').trigger('click');
  await desktop.get(guide + ' header button:last-child').trigger('click');
  await flushPromises();
  expect(await scope.getJson('guide-progress-v1')).toMatchObject({ resume: 2, earned: ['intro'] });
  await desktop.get('[data-system-menu-bar] [aria-label="MeowvOS 系统菜单"]').trigger('click');
  const menu = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find(
    (el) => el.textContent?.trim() === '探索',
  );
  menu!.click();
  const resume = await vi.waitFor(() => desktop.get('[data-window-id="guide"] .banner button'), {
    timeout: 5_000,
  });
  expect(resume.text()).toContain('继续上次引导');
  await resume.trigger('click');
  expect(desktop.get(guide).text()).toContain('把信息放到手边');
  const before = new Set(store.flatItems.map((item) => item.id));
  await desktop.get(guide + ' nav .primary').trigger('click');
  const gallery = await vi.waitFor(() => desktop.get('[data-widget-gallery]'));
  await gallery.get('[data-widget-option="calendar"]').trigger('click');
  await gallery.get('[data-preview-preset="calendar-month"] .gallery-add').trigger('click');
  const added = store.layout.pages[store.currentPage]?.find((item) => !before.has(item.id));
  expect(added).toMatchObject({ widgetType: 'calendar', widgetConfig: { variant: 'month' } });
  await store.flush();
  await flushPromises();
  expect(desktop.get(guide).text()).toContain('已完成');
  await vi.waitFor(() => expect(desktop.get(guide).text()).toContain('给桌面配上音乐'), {
    timeout: 3000,
  });
  boot.scopeStorage.value = new ScopedStorage(new MemoryStorageAdapter(), {
    serverOrigin,
    userId: 'other',
  });
  await flushPromises();
  expect(desktop.find(guide).exists()).toBe(false);
  expect(await boot.scopeStorage.value.get('guide-progress-v1')).toBeNull();
  expect(await scope.getJson('guide-progress-v1')).toMatchObject({
    earned: ['intro', 'widgets'],
    resume: 3,
  });
  desktop.unmount();
  const reloaded = await mountDesktop(scope);
  expect(reloaded.store.flatItems.find((item) => item.id === added?.id)).toEqual(added);
});

it('follows the actual launch, minimize and restore controls, then remembers completion', async () => {
  const scope = new ScopedStorage(new MemoryStorageAdapter(), { serverOrigin, userId: null });
  const { desktop, windows } = await mountDesktop(scope);
  await practice(desktop);
  const step = () => desktop.get(guide).attributes('data-desktop-starter-guide');
  expect(step()).toBe('apps');
  await desktop.get(apps).trigger('click');
  expect(step()).toBe('calculator');
  const tile = await vi.waitFor(() => desktop.get(calculator));
  await vi.waitFor(() => expect(tile.attributes('aria-describedby')).toBeDefined());
  await tile.trigger('click');
  expect(step()).toBe('minimize');
  expect(windows.get('calculator')?.minimized).toBe(false);
  await desktop.get(minimize).trigger('click');
  expect(windows.get('calculator')?.minimized).toBe(true);
  expect(step()).toBe('restore');
  expect(await scope.get(guideKey)).toBe('dismissed');
  await desktop.get(restore).trigger('click');
  expect(windows.get('calculator')?.minimized).toBe(false);
  expect(desktop.find(guide).exists()).toBe(false);
  expect(toastItems.value.some((item) => item.key === 'starter-guide')).toBe(true);
  expect(await scope.get(guideKey)).toBe('completed');
  desktop.unmount();
  const again = await mountDesktop(scope);
  expect(again.desktop.find(guide).exists()).toBe(false);
});

it('follows filtered search and leaves search and composition keys to the launcher', async () => {
  const scope = new ScopedStorage(new MemoryStorageAdapter(), { serverOrigin, userId: null });
  const { desktop, windows } = await mountDesktop(scope);
  await practice(desktop);
  await desktop.get(apps).trigger('click');
  const input = await vi.waitFor(() =>
    desktop.get<HTMLInputElement>('[data-window-id="apps"] input[type=search]'),
  );
  await input.setValue('nonmatching');
  await vi.waitFor(() => expect(desktop.get(guide).text()).toContain('搜索框'));
  await input.trigger('keydown', { key: 'Escape', isComposing: true });
  expect(input.element.value).toBe('nonmatching');
  await input.trigger('keydown', { key: 'Escape' });
  expect(input.element.value).toBe('');
  expect(desktop.get(guide).attributes('data-desktop-starter-guide')).toBe('calculator');
  await input.setValue('计算器');
  await input.trigger('keydown', { key: 'Enter' });
  expect(windows.isOpen('calculator')).toBe(true);
  expect(desktop.get(guide).attributes('data-desktop-starter-guide')).toBe('minimize');
  await desktop.get(guide + ' header button').trigger('keydown', { key: 'Escape' });
  expect(desktop.find(guide).exists()).toBe(false);
  expect(windows.isOpen('calculator')).toBe(true);
  expect(await scope.get(guideKey)).toBe('dismissed');
});

it('pauses for another app or a menu, and closing a window does not finish the tour', async () => {
  const scope = new ScopedStorage(new MemoryStorageAdapter(), { serverOrigin, userId: null });
  const { desktop, windows } = await mountDesktop(scope);
  await practice(desktop);
  await desktop.get('[data-dock-item="app-settings"]').trigger('click');
  expect(desktop.find(guide).exists()).toBe(false);
  windows.close('settings');
  await flushPromises();
  await desktop.get(apps).trigger('click');
  const tile = await vi.waitFor(() => desktop.get(calculator));
  await tile.trigger('click');
  windows.close('calculator');
  await flushPromises();
  expect(desktop.get(guide).attributes('data-desktop-starter-guide')).toBe('apps');
  await desktop.get('[data-desktop-root]').trigger('contextmenu');
  expect(desktop.find(guide).exists()).toBe(false);
  expect(await scope.get(guideKey)).toBe('dismissed');
});

it('respects legacy skip markers and lets an account explicitly replay without writing its scope', async () => {
  const driver = new MemoryStorageAdapter();
  for (const userId of [null, 'known-user']) {
    const scope = new ScopedStorage(driver, { serverOrigin, userId });
    if (!userId) await scope.set(guideKey, 'dismissed');
    const { desktop } = await mountDesktop(scope);
    expect(desktop.find(guide).exists()).toBe(false);
    await desktop.get('[data-system-menu-bar] [aria-label="MeowvOS 系统菜单"]').trigger('click');
    const item = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find(
      (el) => el.textContent?.trim() === '探索',
    );
    expect(item).toBeDefined();
    item!.click();
    await flushPromises();
    await vi.waitFor(() =>
      expect(desktop.get('[data-window-id="guide"]').text()).toContain('快速上手'),
    );
    expect(await scope.get(guideKey)).toBe(userId ? null : 'dismissed');
    desktop.unmount();
    wrapper = undefined;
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

async function openExplorer() {
  const scope = new ScopedStorage(new MemoryStorageAdapter(), { serverOrigin, userId: null });
  const mounted = await mountDesktop(scope);
  await mounted.desktop.get(guide + ' nav button:last-child').trigger('click');
  const frame = await vi.waitFor(() => mounted.desktop.get('[data-window-id="guide"]'));
  await vi.waitFor(() => expect(frame.find('.guide .tile').exists()).toBe(true));
  const click = async (label: string) => {
    const button = frame.findAll('button').find((b) => b.text().trim() === label);
    expect(button, label).toBeDefined();
    await button!.trigger('click');
  };
  return { ...mounted, frame, scope, click };
}

it('keeps search results while reading and resets only guide progress after confirmation', async () => {
  const { frame, scope, click, store } = await openExplorer();
  const layout = store.layout;
  const input = await vi.waitFor(() =>
    frame.get<HTMLInputElement>('[data-window-header] input[type=search]'),
  );
  await input.setValue('PDF');
  expect(frame.findAll('.tile')).toHaveLength(3);
  await frame.get('.tile').trigger('click');
  await click('标为已读');
  await click('下一章');
  expect(frame.get('h2').text()).toBe('实用工具');
  await click('返回搜索结果');
  expect(input.element.value).toBe('PDF');
  expect(frame.findAll('.tile')).toHaveLength(3);
  await click('探索设置');
  expect(input.element.value).toBe('');
  await frame.get('[role=switch]').trigger('click');
  await click('重置探索进度');
  await click('取消');
  await flushPromises();
  expect(await scope.getJson('guide-progress-v1')).toMatchObject({ read: ['files'], tips: true });
  await click('重置探索进度');
  await frame.get('[role=alert] .primary').trigger('click');
  await flushPromises();
  expect(await scope.getJson('guide-progress-v1')).toMatchObject({
    read: [],
    tips: true,
    chapter: '',
  });
  expect(store.layout).toBe(layout);
});

it('uses the shared sidebar and adds a preview to the current page with undo', async () => {
  const { frame, store, click } = await openExplorer();
  const toggle = frame.get('[data-sidebar-action="guide"]');
  await toggle.trigger('click');
  expect(toggle.attributes('aria-expanded')).toBe('false');
  await toggle.trigger('click');
  expect(toggle.attributes('aria-expanded')).toBe('true');
  await click('小组件与侧边栏');
  expect(frame.findAll('.demo [aria-haspopup=menu]')).toHaveLength(2);
  const count = store.flatItems.length;
  await click('添加到桌面');
  await flushPromises();
  expect(store.flatItems.length).toBe(count + 1);
  expect(store.layout.pages[store.currentPage]?.at(-1)?.widgetType).toBe('clock');
  const action = toastItems.value.find((toast) => toast.key === 'guide-widget')?.action;
  expect(action).toBeDefined();
  action!.run();
  expect(store.flatItems.length).toBe(count);
});

it('shows responsive welcome shortcuts and lets visitors add widgets directly', async () => {
  const scope = new ScopedStorage(new MemoryStorageAdapter(), { serverOrigin, userId: null });
  const { desktop, windows, store } = await mountDesktop(scope);
  const expected = launcherApps()
    .map((app) => app.windowId)
    .filter((id) => id !== 'guide');
  for (const width of [390, 768, 1024, 1440]) {
    windows.setViewport({ width, height: 800 });
    await flushPromises();
    const shortcuts = desktop.findAll('[data-welcome-app]');
    expect(shortcuts.map((button) => button.attributes('data-welcome-app'))).toEqual(expected);
  }
  const widgets = desktop.get('[data-welcome-app="widgets"]');
  expect(widgets.attributes('aria-label')).toBe('小组件');
  await widgets.trigger('click');
  expect(desktop.find(guide).exists()).toBe(false);
  expect(windows.isOpen('widgets')).toBe(true);
  const gallery = await vi.waitFor(() => desktop.get('[data-widget-gallery]'));
  const count = store.flatItems.length;
  await gallery.get('.gallery-add').trigger('click');
  expect(store.flatItems.length).toBe(count + 1);
  windows.close('widgets');
  await flushPromises();
  expect(desktop.find(guide).exists()).toBe(false);
  expect(await scope.get(guideKey)).toBe('dismissed');
});

it('finds shortcuts by key, filters by scene and opens the relevant app', async () => {
  const { frame, windows } = await openExplorer();
  const search = await vi.waitFor(() =>
    frame.get<HTMLInputElement>('[data-window-header] input[type=search]'),
  );
  await search.setValue('⌘ + K');
  await frame.get('.tile').trigger('click');
  expect(frame.findAll('.tip')).toHaveLength(1);
  expect(frame.get('.tip').text()).toContain('查找工具');
  await frame.get('.filters button').trigger('click');
  expect(frame.findAll('.shortcuts article')).toHaveLength(8);
  expect(frame.findAll('.tip').length).toBeGreaterThan(20);
  const preview = frame.findAll('.filters button').find((button) => button.text() === '预览')!;
  await preview.trigger('click');
  expect(frame.findAll('.shortcuts article')).toHaveLength(1);
  expect(frame.get('.shortcuts article').text()).toContain('单页模式');
  await frame.get('.shortcuts header button').trigger('click');
  expect(windows.isOpen('preview')).toBe(true);
});
