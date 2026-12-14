import type { FeatureApp } from '@/contracts/feature';
import { centredRect } from '@/shared/windows/geometry';

export const appsFeature: FeatureApp = {
  id: 'app-launcher',
  windows: [
    {
      id: 'apps',
      titleKey: 'desktop.apps',
      floating: true,
      desktopApp: true,
      load: () => import('./AppsApp.vue'),
      placement: {
        initialRect: (viewport) => centredRect(750, 490, viewport),
        minimum: { width: 290, height: 280 },
        aboveDock: true,
        maximizable: true,
        maximizeToFullscreen: true,
      },
      context: ({ id, t, windows, appLauncher }) => ({
        props: {
          t,
          host: appLauncher,
          launch: (windowId: string) => {
            if (windows.openFeature?.(windowId)) windows.minimizeWindow?.(id);
          },
          closeLauncher: () => windows.closeWindow(id),
        },
      }),
    },
  ],
};
