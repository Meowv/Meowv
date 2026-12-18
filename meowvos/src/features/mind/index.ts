import { MIND_EXTENSIONS } from '@/domain/fileFormats';
import type { FeatureApp } from '@/contracts/feature';
import { centredRect } from '@/shared/windows/geometry';
export const mindFeature: FeatureApp = {
  id: 'mind',
  windows: [
    {
      id: 'mind',
      titleKey: 'mind.title',
      floating: true,
      desktopApp: true,
      files: {
        extensions: MIND_EXTENSIONS,
        operations: ['read', 'edit'],
      },
      placement: {
        initialRect: (v) => centredRect(1060, 700, v),
        minimum: { width: 600, height: 420 },
        aboveDock: true,
        maximizable: true,
        maximizeToFullscreen: true,
      },
      load: () => import('./MindApp.vue'),
      context: ({ files, visible, isForeground }) => ({
        props: { files, visible, isForeground },
        beforeClose: () => files?.canClose?.(),
      }),
    },
  ],
};
