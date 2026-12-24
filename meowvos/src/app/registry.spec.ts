import { afterEach, expect, it, vi } from 'vitest';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

it('loads feature window definitions and keeps only the desktop navigation', async () => {
  vi.stubEnv('VITE_ENABLE_EXPLORE', 'true');
  const { featureWindow, launcherApps, visibleNavigation } = await import('./registry');
  const { createAppRouter } = await import('@/router');
  const router = createAppRouter();

  expect(featureWindow('auth')?.placement.compact).toBe(true);
  expect(featureWindow('settings')?.load).toBeTypeOf('function');
  expect(featureWindow('explore')?.load).toBeTypeOf('function');
  expect(featureWindow('chat')?.stage).toEqual({ key: 'app-chat', icon: 'chat' });
  expect(featureWindow('chat')?.placement.minimum).toEqual({ width: 480, height: 360 });
  expect(featureWindow('apps')?.stage?.key).toBe('app-apps');
  expect(launcherApps().map((app) => app.windowId)).not.toContain('apps');
  for (const app of launcherApps()) {
    expect(featureWindow(app.windowId)?.stage).toEqual({ key: app.id, icon: app.icon });
  }
  expect(visibleNavigation().map((feature) => feature.id)).toEqual(['desktop']);
  expect(router.resolve('/').meta.shell).toBe('viewport');
  expect(router.resolve('/explore').meta.appWindowId).toBe('explore');
  expect(router.resolve('/settings').meta).toMatchObject({
    shell: 'viewport',
    navigation: false,
    waitsForDesktop: true,
    appWindowId: 'settings',
    titleKey: 'desktop.settings',
  });
  expect(router.resolve('/settings').matched[0]?.redirect).toBeUndefined();
  expect(router.resolve('/verify-email').meta.shell).toBeUndefined();
  // 首次动态导入全部 feature 在并行跑测试时接近默认 5 秒上限。
}, 20_000);

it('gates feature windows, routes and navigation together', async () => {
  vi.stubEnv('VITE_ENABLE_EXPLORE', 'false');
  const { featureWindow, launcherApps, visibleNavigation, enabledFeatures } =
    await import('./registry');
  const { createAppRouter } = await import('@/router');

  expect(featureWindow('explore')).toBeUndefined();
  expect(launcherApps().some((app) => app.windowId === 'explore')).toBe(false);
  expect(enabledFeatures().some((feature) => feature.id === 'explore')).toBe(false);
  expect(visibleNavigation().some((feature) => feature.id === 'explore')).toBe(false);
  expect(createAppRouter().resolve('/explore').matched[0]?.redirect).toBe('/');
});

it('opens every enabled system app directly from its window path', async () => {
  const { appDeepLinks } = await import('./registry');
  const { createAppRouter } = await import('@/router');
  const router = createAppRouter();
  const links = appDeepLinks();

  for (const path of [
    '/apps',
    '/clock',
    '/weather',
    '/calendar',
    '/notes',
    '/calculator',
    '/music',
    '/preview',
    '/radio',
    '/camera',
    '/chat',
    '/widgets',
    '/explore',
    '/wallpaper',
    '/settings',
  ]) {
    expect(links.map((link) => link.path)).toContain(path);
  }
  for (const link of links) {
    expect(router.resolve(link.path).meta).toMatchObject({
      shell: 'viewport',
      waitsForDesktop: true,
      appWindowId: link.windowId,
    });
    expect(router.resolve(link.path).matched[0]?.redirect).toBeUndefined();
  }
});

it('redirects unknown routes to the desktop', async () => {
  const { createAppRouter } = await import('@/router');
  const router = createAppRouter();

  await router.push('/unknown/path');

  expect(router.currentRoute.value.path).toBe('/');
  expect(router.currentRoute.value.name).toBe('desktop');
});

it('leaves documents to Preview', async () => {
  const { previewHandler, launcherApps } = await import('./registry');
  expect(previewHandler()?.appId).toBe('app-preview');
  const ids = launcherApps().map((app) => app.id);
  for (const id of ['markdown', 'mermaid', 'mind', 'whiteboard', 'books'])
    expect(ids).not.toContain('app-' + id);
});

it('removes unregistered app shortcuts without disturbing neighboring links', async () => {
  const { withSystemApps } = await import('@/domain/systemApps');
  const link = {
    id: 'app-custom',
    type: 'link' as const,
    title: 'Link',
    url: 'https://example.org',
  };
  const layout = withSystemApps({
    pages: [[{ id: 'app-mind', title: 'Mind', type: 'app' }, link]],
  });
  expect(layout.pages).toEqual([[link]]);
});
