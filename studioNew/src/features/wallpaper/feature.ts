import type { FeatureApp } from '@/contracts/feature';
import { WALLPAPER_APP } from '@/domain/systemApps';
import { centredRect, clampWindowRect } from '@/shared/windows/geometry';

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
  ],
};
