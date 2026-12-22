import type { FeatureApp } from '@/contracts/feature';
import { defaultT as t } from '@/i18n';
import SidebarAction from '@/shared/ui/desktop-window/SidebarAction.vue';
import { windowSidebarState } from '@/shared/ui/desktop-window/sidebar';
import { centredRect, clampWindowRect } from '@/shared/windows/geometry';
import { selectedWallpaper } from './detailSelection';
import WallpaperDetailTitleActions from './WallpaperDetailTitleActions.vue';

const minimum = { width: 700, height: 460 };

export const wallpaperFeature: FeatureApp = {
  id: 'wallpaper',
  windows: [
    {
      id: 'wallpaper',
      titleKey: 'wallpaper.title',
      floating: true,
      desktopApp: true,
      load: () => import('./WallpaperWindow.vue'),
      placement: {
        aboveDock: true,
        minimum,
        initialRect: (viewport) =>
          clampWindowRect(centredRect(1080, 700, viewport), viewport, minimum),
      },
      context: (context) => ({
        titleAction: {
          component: SidebarAction,
          props: {
            state: windowSidebarState('wallpaper'),
            t: context.t,
            controls: 'wallpaper-app-sidebar',
          },
        },
        titleActionStart: true,
      }),
    },
    {
      id: 'wallpaper-detail',
      titleKey: (payloadId) => {
        const item = selectedWallpaper.value;
        return item && String(item.id) === payloadId
          ? item.title || t('wallpaper.unnamed', { id: item.id })
          : t('wallpaper.detail');
      },
      floating: false,
      load: () => import('./WallpaperDetailWindow.vue'),
      props: (_translate, payloadId) => ({ itemId: payloadId }),
      context: (context) => ({
        titleActions: [{ component: WallpaperDetailTitleActions, props: { context } }],
      }),
      placement: {
        aboveDock: true,
        minimum: { width: 480, height: 360 },
        initialRect: (viewport) => centredRect(760, 600, viewport),
      },
    },
  ],
};
