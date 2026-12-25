import { lazyPreview } from './lazyPreview';
import { type Component } from 'vue';
import ImagePreview from './media/ImagePreview.vue';
import MediaPreview from './media/MediaPreview.vue';
import TextPreview from './text/TextPreview.vue';
import type { usePreviewSession } from './usePreviewSession';

type ContentKind = Exclude<
  NonNullable<ReturnType<typeof usePreviewSession>['view']['value']>['kind'],
  'loading' | 'error' | 'info' | 'image' | 'text'
>;
export const renderers = {
  bitmap: ImagePreview,
  media: MediaPreview,
  'plain-text': TextPreview,
  font: lazyPreview(() => import('./media/FontPreview.vue')),
  pdf: lazyPreview(() => import('./pdf/PdfPreview.vue')),
  special: lazyPreview(() => import('./special/SpecialPreview.vue')),
  archive: lazyPreview(() => import('./archive/ArchivePreview.vue')),
} satisfies Record<ContentKind, Component>;
