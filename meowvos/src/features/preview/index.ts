import type { FeatureApp } from '@/contracts/feature';
import { centredRect } from '@/shared/windows/geometry';

export const previewFeature: FeatureApp = {
  id: 'preview',
  windows: [
    {
      id: 'preview',
      titleKey: 'preview.title',
      floating: true,
      desktopApp: true,
      files: { role: 'preview', extensions: [], operations: ['read'] },
      placement: {
        initialRect: (viewport) => centredRect(900, 650, viewport),
        minimum: { width: 390, height: 360 },
        aboveDock: true,
        maximizable: true,
        maximizeToFullscreen: true,
      },
      load: () => import('./PreviewApp.vue'),
      context: ({ files, isForeground }) => ({ props: { files: files?.preview, isForeground } }),
    },
  ],
};
