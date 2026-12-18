import { MERMAID_EXTENSIONS } from '@/domain/fileFormats';
import type { FeatureApp } from '@/contracts/feature';
import { centredRect } from '@/shared/windows/geometry';
export const mermaidFeature: FeatureApp = {
  id: 'mermaid',
  windows: [
    {
      id: 'mermaid',
      titleKey: 'mermaid.title',
      floating: true,
      desktopApp: true,
      files: {
        extensions: MERMAID_EXTENSIONS,
        operations: ['read', 'edit'],
      },
      placement: {
        initialRect: (v) => centredRect(1080, 700, v),
        minimum: { width: 600, height: 420 },
        aboveDock: true,
        maximizable: true,
        maximizeToFullscreen: true,
      },
      load: () => import('./MermaidApp.vue'),
      context: ({ files, visible, isForeground }) => ({
        props: { files, visible, isForeground },
        beforeClose: () => files?.canClose?.(),
      }),
    },
  ],
};
