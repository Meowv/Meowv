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
  expect(router.resolve('/explore').matched[0]?.redirect).toBe('/');
  expect(router.resolve('/settings').matched[0]?.redirect).toBe('/');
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

it('redirects unknown routes to the desktop', async () => {
  const { createAppRouter } = await import('@/router');
  const router = createAppRouter();

  await router.push('/unknown/path');

  expect(router.currentRoute.value.path).toBe('/');
  expect(router.currentRoute.value.name).toBe('desktop');
});

it('routes compound P2 files without claiming Markdown or arbitrary JSON', async () => {
  const { fileHandlers, launcherApps } = await import('./registry');
  const { matchFile } = await import('@/core/files/sessions');
  const handlers = fileHandlers();
  const apps = (name: string) =>
    matchFile({ name, type: '' }, handlers).handlers.map((h) => h.appId);
  for (const name of ['a.mmd', 'a.mermaid', 'a.MERMAID.JSON'])
    expect(apps(name)).toEqual(['app-mermaid']);
  expect(apps('a.mind')).toEqual(['app-mind']);
  expect(apps('a.excalidraw')).toEqual(['app-whiteboard']);
  expect(apps('a.md')).toEqual(['app-markdown']);
  expect(apps('a.json')).toEqual([]);
  expect(apps('a.excalidrawlib')).toEqual([]);
  expect(launcherApps().map((app) => app.id)).toEqual(
    expect.arrayContaining(['app-mermaid', 'app-mind', 'app-whiteboard']),
  );
});
