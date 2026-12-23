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
        previewByDefault: [...PDF_EXTENSIONS, 'txt'],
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

// 仅创建临时分页会话，不加入书架或保存进度。
export async function openBookPreview(file: File, signal: AbortSignal) {
  const [{ PublicationLoader }, { DEFAULT_READER_LAYOUT }] = await Promise.all([
    import('./publication/PublicationLoader'),
    import('./publication/defaults'),
  ]);
  const book = await PublicationLoader.open(file, { signal });
  try {
    const pages = await book.paginate(DEFAULT_READER_LAYOUT, { signal });
    return { pages, dispose: () => book.dispose() };
  } catch (error) {
    await book.dispose();
    throw error;
  }
}
