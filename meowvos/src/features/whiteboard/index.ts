import { DRAW_EXTENSIONS } from '@/domain/fileFormats';
import type { FeatureApp } from '@/contracts/feature';
import { centredRect } from '@/shared/windows/geometry';
export const whiteboardFeature: FeatureApp = {
  id: 'whiteboard',
  windows: [
    {
      id: 'whiteboard',
      titleKey: 'whiteboard.title',
      floating: true,
      desktopApp: true,
      files: {
        extensions: DRAW_EXTENSIONS,
        operations: ['read', 'edit'],
      },
      placement: {
        initialRect: (v) => centredRect(1100, 720, v),
        minimum: { width: 560, height: 420 },
        aboveDock: true,
        maximizable: true,
        maximizeToFullscreen: true,
      },
      load: () => import('./WhiteboardApp.vue'),
      context: ({ files, visible, isForeground }) => ({
        props: { files, visible, isForeground },
        beforeClose: () => files?.canClose?.(),
      }),
    },
  ],
};
