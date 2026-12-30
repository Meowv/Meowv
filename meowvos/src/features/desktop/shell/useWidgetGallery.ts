import { computed, shallowRef, type Ref } from 'vue';
import type { DesktopItem, DesktopPosition } from '@/domain/desktop';
import type { WidgetConfig } from '@/domain/widget';
import type { Translate } from '@/i18n';
import { createDefaultConfig, supportsSize, type WidgetSelection } from '@/features/widgets';
import { showToast } from '@/shared/composables/useToast';
import type { useDesktopStore } from '../stores/desktop';
import type { useDesktopDrag, CommitTarget } from '../composables/useDesktopDrag';
import { getDesktopGridMetrics, getWidgetPixelSize } from '../engine/gridMetrics';

export const GALLERY_WIDGET_ID = 'gallery-placement';

interface WidgetGalleryOptions {
  store: ReturnType<typeof useDesktopStore>;
  metrics: Readonly<Ref<ReturnType<typeof getDesktopGridMetrics>>>;
  getDrag: () => ReturnType<typeof useDesktopDrag>;
  pageIndexForGallery: () => number | undefined;
  goToPage: (index: number) => void;
  t: Translate;
  notes?: ReturnType<typeof import('./useDesktopNotes').useDesktopNotes>;
}

export function useWidgetGallery({
  store,
  metrics,
  getDrag,
  pageIndexForGallery,
  goToPage,
  t,
  notes,
}: WidgetGalleryOptions) {
  const galleryWidget = shallowRef<DesktopItem | null>(null);
  let grabbedSelection: WidgetSelection | undefined;
  const galleryFeedback = shallowRef<WidgetSelection | null>(null);

  function addGalleryWidget(
    selection: WidgetSelection,
    pageIndex: number,
    placement?: { position: DesktopPosition; columns: number },
  ): boolean {
    const { type, size } = selection;
    if (pageIndexForGallery() === undefined || !supportsSize(type, size)) return false;
    const place = (config: WidgetConfig): boolean => {
      if (pageIndexForGallery() === undefined) return false;
      if (!store.canAddToPage(pageIndex)) {
        showToast(t('widget.gallery.full'), { kind: 'warning' });
        return false;
      }
      const previous = store.layout;
      if (!store.addWidget(type, size, config, pageIndex, placement)) {
        showToast(t('desktop.saveFailed'), { kind: 'error' });
        return false;
      }
      if (!placement) store.saveSnapshot(previous);
      galleryFeedback.value = { ...selection };
      if (pageIndex !== store.currentPage) goToPage(pageIndex);
      return true;
    };
    if (type === 'stickyNote' && !selection.config) {
      if (!notes) return false;
      void notes.createInWidget(place);
      return true;
    }
    const config = selection.config ?? createDefaultConfig(type);
    return !!config && place(config);
  }

  function chooseGalleryNote(selection: WidgetSelection): void {
    const pageIndex = pageIndexForGallery();
    if (pageIndex === undefined || !store.canAddToPage(pageIndex)) return;
    notes?.select('notes.choose', selection.size, (config) => {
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

  function commit(target: CommitTarget): boolean {
    if (!grabbedSelection || target.kind !== 'place' || !target.position) return false;
    const { pageIndex, columns } = target.plan;
    return addGalleryWidget(grabbedSelection, pageIndex, { position: target.position, columns });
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
    commit,
    galleryDragging,
  };
}
