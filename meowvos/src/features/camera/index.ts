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
      context: ({ payloadId, visible, suspended, isForeground, windows }) => ({
        props: {
          previewKey: payloadId,
          visible,
          suspended,
          isForeground,
          login: () => windows.openFeature?.('auth'),
        },
      }),
    },
  ],
};

export { playback as cameraPlayback, message as cameraProblem } from './playback';
export {
  claimCameraPreview,
  releaseCameraPreview,
  transferCameraPreview,
  cancelCameraTransfer,
} from './previewOwner';

export type { CameraTransfer } from './previewOwner';
export type { PlaybackUpdate as CameraUpdate } from './playback';
