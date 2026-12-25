import { lazyPreview } from './lazyPreview';
import { type Component } from 'vue';
import ImagePreview from './ImagePreview.vue';
import MediaPreview from './MediaPreview.vue';
import TextPreview from './TextPreview.vue';
import type { usePreviewSession } from './usePreviewSession';

type ContentKind = Exclude<
  NonNullable<ReturnType<typeof usePreviewSession>['view']['value']>['kind'],
  'loading' | 'error' | 'info' | 'image' | 'text'
>;
export const renderers = {
  bitmap: ImagePreview,
  media: MediaPreview,
  'plain-text': TextPreview,
  font: lazyPreview(() => import('./FontPreview.vue')),
  pdf: lazyPreview(() => import('./PdfPreview.vue')),
  special: lazyPreview(() => import('./SpecialPreview.vue')),
  archive: lazyPreview(() => import('./ArchivePreview.vue')),
} satisfies Record<ContentKind, Component>;
