import { ANALYTICS_KEY } from '@/contracts/analytics';
import { createApp, nextTick } from 'vue';
import { createPinia, setActivePinia } from 'pinia';
import App from '@/App.vue';
import { initAnalytics } from '@/app/analytics';
import { bootstrap } from '@/app/bootstrap';
import { createStartupScreen } from '@/app/startupScreen';
import { createAppRouter } from '@/router';
import { BOOT_RESULT_KEY, DESKTOP_READY_KEY, type PrepareDesktopVisual } from '@/contracts/boot';
import { disableNativeContextMenu } from '@/shared/composables/disableNativeContextMenu';
import '@/shared/styles/index.css';

// 先装上全局右键屏蔽，启动中、启动失败和任意路由页面的原生菜单都不会出现。
disableNativeContextMenu();

const root = document.getElementById('app')!;
const startup = createStartupScreen(root, document.getElementById('meowv-boot')!);

/**
 * 启动顺序即契约：Pinia 先激活，bootstrap 完成水合后才首次绘制，
 * 最后挂载路由，避免重定向与容器初始化竞争。
 */
async function start(): Promise<void> {
  if (!startup.pending()) return;

  const app = createApp(App);
  const pinia = createPinia();
  app.use(pinia);
  setActivePinia(pinia);

  startup.report('entry');
  const boot = await bootstrap({ reportProgress: startup.report });
  if (!startup.pending()) return;

  app.provide(BOOT_RESULT_KEY, boot);
  app.provide(ANALYTICS_KEY, initAnalytics(boot.scopeStorage));
  const desktopReady = new Promise<PrepareDesktopVisual | undefined>((resolve) =>
    app.provide(DESKTOP_READY_KEY, resolve),
  );
  const router = createAppRouter();
  app.use(router);
  await router.isReady();
  if (!startup.pending()) return;
  startup.report('route');

  app.mount(root);
  const prepareVisual = await (router.currentRoute.value.meta.waitsForDesktop
    ? desktopReady
    : nextTick(() => undefined));
  await startup.finish(prepareVisual);
}

start().catch((error: unknown) => {
  console.error('[meowv] bootstrap failed', error);
  startup.fail();
});
