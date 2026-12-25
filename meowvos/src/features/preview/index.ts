import { editInTools, type DeliveryTarget } from '@/features/tools';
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
      files: 'preview',
      placement: {
        initialRect: (viewport) => centredRect(900, 650, viewport),
        minimum: { width: 390, height: 360 },
        aboveDock: true,
        maximizable: true,
        maximizeToFullscreen: true,
      },
      load: () => import('./PreviewApp.vue'),
      context: ({ files, isForeground, windows }) => ({
        props: {
          files,
          isForeground,
          edit: (file: File, target: DeliveryTarget) => editInTools(windows, file, target),
        },
      }),
    },
  ],
};
