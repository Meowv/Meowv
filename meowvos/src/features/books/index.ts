import { BOOK_EXTENSIONS, PDF_EXTENSIONS } from '@/domain/fileFormats';
import type { FeatureApp } from '@/contracts/feature';
import { centredRect } from '@/shared/windows/geometry';
export { useShelf } from './shelf';
export const booksFeature: FeatureApp = {
  id: 'books',
  windows: [
    {
      id: 'books',
      titleKey: 'books.title',
      floating: true,
      desktopApp: true,
      files: {
        extensions: [...PDF_EXTENSIONS, ...BOOK_EXTENSIONS, 'txt'],
        mimeTypes: ['text/plain', 'application/pdf', 'application/epub+zip'],
        operations: ['read'],
      },
      load: () => import('./BooksApp.vue'),
      placement: {
        initialRect: (v) => centredRect(1000, 680, v),
        minimum: { width: 560, height: 420 },
        aboveDock: true,
        maximizable: true,
        maximizeToFullscreen: true,
      },
      context: ({ files, visible, isForeground, payloadId }) => ({
        props: { files, visible, isForeground, resume: payloadId },
      }),
    },
  ],
};
export { default as BookCover } from './Cover.vue';
