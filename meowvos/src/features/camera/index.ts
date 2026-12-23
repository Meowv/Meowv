import { defineAsyncComponent } from 'vue';
import type { FeatureApp } from '@/contracts/feature';
import { centredRect } from '@/shared/windows/geometry';

const CameraTitleActions = defineAsyncComponent(() => import('./CameraTitleActions.vue'));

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
      context: ({ visible, isForeground, windows }) => ({
        props: { visible, isForeground, login: () => windows.openFeature?.('auth') },
        titleAction: { component: CameraTitleActions, props: {} },
      }),
    },
  ],
};
