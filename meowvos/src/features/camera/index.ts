import type { FeatureApp } from '@/contracts/feature';
import { centredRect } from '@/shared/windows/geometry';

export const cameraFeature: FeatureApp = {
  id: 'camera',
  windows: [
    {
      id: 'camera',
      floating: true,
      desktopApp: true,
      titleKey: 'camera.title',
      placement: {
        initialRect: (v) => centredRect(1000, 650, v),
        minimum: { width: 480, height: 360 },
        aboveDock: true,
        maximizable: true,
        maximizeToFullscreen: true,
      },
      load: () => import('./CameraApp.vue'),
      context: ({ visible, suspended, isForeground, windows }) => ({
        props: { visible, suspended, isForeground, login: () => windows.openFeature?.('auth') },
      }),
    },
  ],
};
