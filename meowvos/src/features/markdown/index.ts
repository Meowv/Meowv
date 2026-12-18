import { MARKDOWN_EXTENSIONS } from '@/domain/fileFormats';
import type { FeatureApp } from '@/contracts/feature';
import { centredRect } from '@/shared/windows/geometry';
export const markdownFeature: FeatureApp = {
  id: 'markdown',
  windows: [
    {
      id: 'markdown',
      titleKey: 'markdown.title',
      floating: true,
      desktopApp: true,
      files: {
        extensions: MARKDOWN_EXTENSIONS,
        mimeTypes: ['text/markdown', 'text/plain'],
        operations: ['read', 'edit'],
      },
      placement: {
        initialRect: (v) => centredRect(1120, 740, v),
        minimum: { width: 640, height: 440 },
        aboveDock: true,
        maximizable: true,
        maximizeToFullscreen: true,
      },
      load: () => import('./MarkdownApp.vue'),
      context: ({ files, visible, isForeground }) => ({
        props: { files, visible, isForeground },
        beforeClose: () => files?.canClose?.(),
      }),
    },
  ],
};
