import type { FeatureApp } from '@/contracts/feature';
import { MediaSidebarAction } from '@/features/media';
import { centredRect } from '@/shared/windows/geometry';

/** 电台窗口；目录与播放状态独立于窗口生命周期。 */
export const radioFeature: FeatureApp = {
  id: 'radio',
  windows: [
    {
      id: 'radio',
      titleKey: 'radio.title',
      floating: true,
      desktopApp: true,
      load: () => import('./RadioApp.vue'),
      placement: {
        initialRect: (viewport) => centredRect(900, 620, viewport),
        minimum: { width: 520, height: 420 },
        aboveDock: true,
        maximizable: true,
        maximizeToFullscreen: true,
      },
      context: (context) => ({
        titleAction: {
          component: MediaSidebarAction,
          props: { app: 'radio', t: context.t },
        },
        titleActionStart: true,
        props: { t: context.t, isForeground: context.isForeground },
      }),
    },
  ],
};
