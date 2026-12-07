import { computed, shallowRef, type Ref } from 'vue';
import type { DesktopItem, DesktopLayout } from '@/domain/desktop';
import type { WidgetConfig } from '@/domain/widget';
import type { Translate } from '@/i18n';
import { createDefaultConfig, supportsSize, type WidgetSelection } from '@/features/widgets';
import { showToast } from '@/shared/composables/useToast';
import type { useDesktopStore } from '../stores/desktop';
import type { useDesktopDrag, CommitTarget } from '../composables/useDesktopDrag';
import { PAGE_DROP_PREFIX } from '../engine/collisionEngine';
import { getDesktopGridMetrics, getWidgetPixelSize } from '../engine/gridMetrics';
import { ensurePageCount, insertAt, locateItem } from '../engine/layoutEngine';

export const GALLERY_WIDGET_ID = 'gallery-placement';

interface WidgetGalleryOptions {
  store: ReturnType<typeof useDesktopStore>;
  metrics: Readonly<Ref<ReturnType<typeof getDesktopGridMetrics>>>;
  getDrag: () => ReturnType<typeof useDesktopDrag>;
  pageIndexForGallery: () => number | undefined;
  goToPage: (index: number) => void;
  showPreview: (layout: DesktopLayout | null) => void;
  t: Translate;
  notes?: ReturnType<typeof import('./useDesktopNotes').useDesktopNotes>;
}

export function useWidgetGallery({
  store,
  metrics,
  getDrag,
  pageIndexForGallery,
  goToPage,
  showPreview,
  t, notes,
}: WidgetGalleryOptions) {
  const galleryWidget = shallowRef<DesktopItem | null>(null);
  let grabbedSelection: WidgetSelection | undefined;
  const galleryFeedback = shallowRef<WidgetSelection | null>(null);

  function addGalleryWidget(
    selection: WidgetSelection,
    pageIndex: number,
    beforeId?: string,
  ): void {
    const { type, size } = selection;
    if (pageIndexForGallery() === undefined || !supportsSize(type, size)) return;
    const place = (config: WidgetConfig): boolean => {
      if (pageIndexForGallery() === undefined) return false;
      if (!store.canAddToPage(pageIndex)) {
        showToast(t('widget.gallery.full'), { kind: 'warning' });
        return false;
      }
      const previous = store.layout;
      if (!store.addWidget(type, size, config, pageIndex, beforeId)) {
        showToast(t('desktop.saveFailed'), { kind: 'error' });
        return false;
      }
      store.saveSnapshot(previous);
      galleryFeedback.value = { ...selection };
      if (pageIndex !== store.currentPage) goToPage(pageIndex);
      return true;
    };
    if (type === 'stickyNote' && !selection.config) {
      void notes?.createInWidget(place);
      return;
    }
    const config = selection.config ?? createDefaultConfig(type);
    if (config) place(config);
  }

  function chooseGalleryNote(selection: WidgetSelection): void {
    const pageIndex = pageIndexForGallery();
    if (pageIndex === undefined || !store.canAddToPage(pageIndex)) return;
    notes?.select('notes.choose', selection.size, config => {
      if (!store.canAddToPage(pageIndex)) return false;
      const previous = store.layout;
      if (!store.addWidget(selection.type, selection.size, config, pageIndex)) return false;
      store.saveSnapshot(previous);
      galleryFeedback.value = { ...selection };
      if (pageIndex !== store.currentPage) goToPage(pageIndex);
      return true;
    });
  }

  function onWidgetAdded(selection: WidgetSelection, event: MouseEvent): void {
    if (event.detail !== 0 && getDrag().consumeClickSuppression()) return;
    const pageIndex = pageIndexForGallery();
    if (pageIndex !== undefined) addGalleryWidget(selection, pageIndex);
  }

  function onWidgetGrab(selection: WidgetSelection, event: PointerEvent): void {
    if (event.button !== 0 || !event.isPrimary || galleryWidget.value || getDrag().isDragging.value)
      return;
    const item: DesktopItem = {
      id: GALLERY_WIDGET_ID,
      type: 'widget',
      title: '',
      widgetType: selection.type,
      widgetSize: selection.size,
      widgetConfig: selection.config,
    };
    if (
      getDrag().onPointerDown(
        event,
        item,
        'page',
        getWidgetPixelSize(selection.size, metrics.value),
      )
    ) {
      grabbedSelection = selection;
      galleryWidget.value = item;
    }
  }

  function commit(target: CommitTarget): void {
    const item = galleryWidget.value;
    const destination =
      target.kind === 'to-page'
        ? { pageIndex: target.pageIndex }
        : target.kind === 'reorder'
          ? galleryDestination(target.targetId)
          : null;
    if (item && grabbedSelection && destination) {
      addGalleryWidget(grabbedSelection, destination.pageIndex, destination.beforeId);
    } else if (target.kind === 'reorder') {
      showToast(t('desktop.saveFailed'), { kind: 'error' });
    }
  }

  function galleryDestination(targetId: string): { pageIndex: number; beforeId?: string } | null {
    if (targetId.startsWith(PAGE_DROP_PREFIX)) {
      return { pageIndex: Number(targetId.slice(PAGE_DROP_PREFIX.length)) };
    }
    const location = locateItem(store.layout, targetId);
    return location && !location.parentFolderId
      ? { pageIndex: location.pageIndex, beforeId: targetId }
      : null;
  }

  function previewGalleryDrop(targetId: string | null): void {
    const item = galleryWidget.value;
    const destination = targetId ? galleryDestination(targetId) : null;
    if (!item || !destination || !store.canAddToPage(destination.pageIndex)) {
      showPreview(null);
      return;
    }
    const { pageIndex, beforeId } = destination;
    const pages = ensurePageCount(store.desktopLayout.pages, pageIndex);
    const page = pages[pageIndex]!;
    const index =
      beforeId === undefined ? page.length : page.findIndex(({ id }) => id === beforeId);
    if (index < 0) {
      showPreview(null);
      return;
    }
    pages[pageIndex] = insertAt(page, index, item);
    showPreview({ pages });
  }

  const galleryDragging = computed(
    () => getDrag().isDragging.value && getDrag().draggingId.value === GALLERY_WIDGET_ID,
  );
  return {
    galleryWidget,
    galleryFeedback,
    onWidgetAdded,
    chooseGalleryNote,
    onWidgetGrab,
    previewGalleryDrop,
    commit,
    galleryDragging,
  };
}
