import { chatFeature } from '@/features/chat';
import { mermaidFeature } from '@/features/mermaid';
import { mindFeature } from '@/features/mind';
import { whiteboardFeature } from '@/features/whiteboard';
import { booksFeature } from '@/features/books';
import { markdownFeature } from '@/features/markdown';
import { cameraFeature } from '@/features/camera';
import { previewFeature } from '@/features/preview';
import { appsFeature } from '@/features/app-launcher';
import { APP_REGISTRY } from '@/domain/systemApps';
import { widgetAppFeature } from '@/features/widgets';
import { defineAsyncComponent } from 'vue';
import type { FeatureApp, FeatureNav, FeatureWindow } from '@/contracts/feature';
import { isCapabilityEnabled } from './capability';
import { desktopFeature } from '@/features/desktop';
import { accountFeature } from '@/features/account';
import { exploreFeature } from '@/features/explore';
import { menuBarFeature } from '@/features/menu-bar';
import { notesFeature } from '@/features/notes';
import { radioFeature } from '@/features/radio';
import { musicFeature } from '@/features/music';
import { wallpaperFeature } from '@/features/wallpaper';
import { settingsFeature } from '@/features/settings';

/**
 * 新增功能 = 新增目录 + 在此登记一项；外壳、路由和启动流程都无需改动。
 * 纯库模块与独立的后台 HTML 入口不在此登记：它们不提供路由、导航项或窗口。
 */
const featureApps: FeatureApp[] = [
  desktopFeature,
  accountFeature,
  exploreFeature,
  settingsFeature,
  wallpaperFeature,
  notesFeature,
  radioFeature,
  musicFeature,
  menuBarFeature,
  widgetAppFeature,
  booksFeature,
  markdownFeature,
  previewFeature,
  cameraFeature,
  mermaidFeature,
  mindFeature,
  whiteboardFeature,
  chatFeature,
  appsFeature,
];

export function enabledFeatures(): FeatureApp[] {
  return featureApps.filter(
    (feature) => feature.capability === undefined || isCapabilityEnabled(feature.capability),
  );
}

const featureWindows = new Map<
  string,
  FeatureWindow & { component: ReturnType<typeof defineAsyncComponent> }
>();
for (const definition of enabledFeatures().flatMap((feature) => feature.windows ?? [])) {
  if (featureWindows.has(definition.id))
    throw new Error(`Duplicate feature window: ${definition.id}`);
  const app = APP_REGISTRY.find(({ windowId }) => definition.id === windowId);
  let pending: ReturnType<FeatureWindow['load']> | undefined;
  const load = definition.files
    ? () => {
        pending ??= definition.load().catch((error) => {
          pending = undefined;
          throw error;
        });
        return pending;
      }
    : definition.load;
  featureWindows.set(definition.id, {
    ...definition,
    ...(app && { stage: { key: app.id, icon: app.icon }, showInDock: true }),
    load,
    component: defineAsyncComponent(load),
  });
}

// 文件关联只来自已启用的系统应用窗口。准备组件时才加载应用代码。
export function fileHandlers() {
  return APP_REGISTRY.flatMap(({ id: appId, windowId }) => {
    const entry = featureWindows.get(windowId);
    if (!entry?.files) return [];
    return [{ ...entry.files, appId, windowId, instanceId: entry.instanceId, prepare: entry.load }];
  });
}

// 保留声明但当前关闭的专用关联；隐藏功能不能成为隐式预览的绕行入口。
export function unavailableFileHandlers() {
  const disabled = featureApps
    .filter(
      (feature) => feature.capability !== undefined && !isCapabilityEnabled(feature.capability),
    )
    .flatMap((feature) => feature.windows ?? []);
  return APP_REGISTRY.flatMap(({ id: appId, windowId }) => {
    const files = disabled.find((window) => window.id === windowId)?.files;
    return files && files.role !== 'preview' ? [{ ...files, appId, windowId }] : [];
  });
}

export function featureWindow(id: string) {
  return featureWindows.get(id);
}

/** 应用外壳导航中可见的功能：按能力开关过滤，并按 `order` 排序。 */
export function visibleNavigation(): Array<FeatureApp & { nav: FeatureNav }> {
  // enabledFeatures 已经按能力过滤，这里只保留有导航项的条目。
  return enabledFeatures()
    .filter((feature): feature is FeatureApp & { nav: FeatureNav } => feature.nav !== undefined)
    .sort((a, b) => (a.nav.order ?? 100) - (b.nav.order ?? 100));
}

export function launcherApps() {
  return APP_REGISTRY.filter((app) => app.showInLauncher && featureWindows.has(app.windowId));
}
