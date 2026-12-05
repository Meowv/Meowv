import type { FeatureApp } from '@/contracts/feature';
import { WALLPAPER_APP } from '@/domain/systemApps';
import { defaultT as t } from '@/i18n';
import { centredRect, clampWindowRect } from '@/shared/windows/geometry';
import { selectedWallpaper } from './detailSelection';

const minimum = { width: 700, height: 460 };

export const wallpaperFeature: FeatureApp = {
  id: 'wallpaper',
  windows: [
    {
      id: 'wallpaper',
      titleKey: 'wallpaper.title',
      floating: true,
      desktopApp: true,
      stage: { key: WALLPAPER_APP.id, icon: 'wallpapers' },
      load: () => import('./WallpaperWindow.vue'),
      placement: {
        aboveDock: true,
        minimum,
        initialRect: (viewport) =>
          clampWindowRect(centredRect(1080, 700, viewport), viewport, minimum),
      },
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
      placement: {
        aboveDock: true,
        minimum: { width: 480, height: 360 },
        initialRect: (viewport) => centredRect(760, 600, viewport),
      },
    },
  ],
};
