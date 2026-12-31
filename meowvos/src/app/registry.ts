import { chatFeature } from '@/features/chat';
import { cameraFeature } from '@/features/camera';
import { toolsFeature } from '@/features/tools';
import { previewFeature } from '@/features/preview';
import { appsFeature } from '@/features/app-launcher';
import { APP_REGISTRY } from '@/domain/systemApps';
import { widgetAppFeature } from '@/features/widgets';
import { defineAsyncComponent, defineComponent, h, shallowRef, type Component } from 'vue';
import { defaultT } from '@/i18n';
import AppContentState from '@/shared/ui/AppContentState.vue';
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
  toolsFeature,
  previewFeature,
  cameraFeature,
  chatFeature,
  appsFeature,
];

export function enabledFeatures(): FeatureApp[] {
  return featureApps.filter(
    (feature) => feature.capability === undefined || isCapabilityEnabled(feature.capability),
  );
}

export function lazyWindow(load: FeatureWindow['load'], nameKey = '') {
  return defineComponent({
    inheritAttrs: false,
    setup(_, { attrs, slots }) {
      const view = shallowRef<Component>();
      function retry() {
        view.value = defineAsyncComponent({
          loader: async () => {
            let timeout: ReturnType<typeof setTimeout> | undefined;
            try {
              return await Promise.race([
                load(),
                new Promise<never>((_, reject) => {
                  timeout = setTimeout(() => reject(new Error('Window load timeout')), 30000);
                }),
              ]);
            } catch {
              return defineComponent({
                inheritAttrs: false,
                setup: () => () =>
                  h(AppContentState, {
                    kind: 'error',
                    label: defaultT('common.operationFailed'),
                    actionLabel: defaultT('common.retry'),
                    onAction: retry,
                  }),
              });
            } finally {
              clearTimeout(timeout);
            }
          },
          delay: 180,
          loadingComponent: () =>
            h(AppContentState, {
              kind: 'loading',
              label: [nameKey && defaultT(nameKey), defaultT('common.loading')]
                .filter(Boolean)
                .join(' '),
            }),
        });
      }
      retry();
      return () => h(view.value!, attrs, slots);
    },
  });
}
const featureWindows = new Map<
  string,
  FeatureWindow & { component: ReturnType<typeof lazyWindow> }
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
    component: lazyWindow(load, app?.titleKey),
  });
}

export function previewHandler() {
  const app = APP_REGISTRY.find(
    ({ windowId }) => featureWindows.get(windowId)?.files === 'preview',
  );
  if (!app) return;
  return { appId: app.id, windowId: app.windowId, prepare: featureWindows.get(app.windowId)!.load };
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

/** 地址栏直达入口：路径取窗口 id，仅包含当前构建已启用窗口的系统应用。 */
export function appDeepLinks() {
  return APP_REGISTRY.filter((app) => featureWindows.has(app.windowId)).map((app) => ({
    path: `/${app.windowId}`,
    windowId: app.windowId,
    titleKey: app.titleKey,
  }));
}
