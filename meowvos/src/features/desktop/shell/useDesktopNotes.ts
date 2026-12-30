import { shallowRef } from 'vue';
import type { WindowGateway, WindowView, WindowViewSource } from '@/contracts/windows';
import type { DesktopItem, WidgetSize } from '@/domain/desktop';
import { readStickyNoteConfig, type WidgetConfig } from '@/domain/widget';
import { NoteSelector, openNoteWindow, useNotesStore } from '@/features/notes';
import type { Translate } from '@/i18n';
import { showToast } from '@/shared/composables/useToast';
import { centredRect } from '@/shared/windows/geometry';
import type { useDesktopStore } from '../stores/desktop';

const SELECTOR = 'notes-widget-selector';

export function useDesktopNotes(
  store: ReturnType<typeof useDesktopStore>,
  windows: WindowGateway,
  t: Translate,
) {
  const notes = useNotesStore();
  const choice = shallowRef<{
    title: string;
    size: WidgetSize;
    apply: (config: WidgetConfig<'stickyNote'>) => boolean;
  }>();
  const fail = () => showToast(t('desktop.saveFailed'), { kind: 'error' });

  function resolve(window: WindowViewSource): WindowView | undefined {
    if (window.id !== SELECTOR || !choice.value) return;
    const request = choice.value;
    return {
      component: NoteSelector,
      title: t(request.title),
      props: { t, title: t('notes.search'), allowNew: true },
      listeners: {
        choose: (id: string) => {
          if (request.apply({ widgetType: 'stickyNote', mode: 'single', noteId: id }))
            windows.closeWindow(SELECTOR);
        },
        new: () => void createInWidget(request.apply, SELECTOR),
      },
    };
  }

  function select(
    title: string,
    size: WidgetSize,
    apply: NonNullable<typeof choice.value>['apply'],
  ) {
    choice.value = { title, size, apply };
    windows.openWindow(SELECTOR, t(title), {
      aboveDock: true,
      minimum: { width: 240, height: 220 },
      initialRect: (area) => centredRect(365, 380, area),
    });
  }

  function change(item: DesktopItem, size = item.widgetSize ?? 'medium') {
    select('notes.choose', size, (config) => {
      const current = store.flatItems.find(
        (entry) => entry.id === item.id && entry.widgetType === 'stickyNote',
      );
      if (!current) return false;
      store.saveSnapshot();
      store.updateItem(item.id, { widgetSize: size, widgetConfig: config });
      return true;
    });
  }

  async function placeCreatedNote(id: string, apply: NonNullable<typeof choice.value>['apply']) {
    const before = new Map(store.flatItems.map((item) => [item.id, item]));
    if (!apply({ widgetType: 'stickyNote', mode: 'single', noteId: id })) return false;
    const target = store.flatItems.find(
      (item) =>
        item.widgetConfig?.widgetType === 'stickyNote' &&
        item.widgetConfig.mode === 'single' &&
        item.widgetConfig.noteId === id,
    );
    if (!target) return false;
    try {
      await store.flush();
      return true;
    } catch (error) {
      const current = store.flatItems.find((item) => item.id === target.id);
      if (
        current?.widgetConfig?.widgetType === 'stickyNote' &&
        current.widgetConfig.mode === 'single' &&
        current.widgetConfig.noteId === id
      ) {
        const previous = before.get(target.id);
        if (previous)
          store.updateItem(current.id, {
            widgetSize: previous.widgetSize,
            widgetConfig: previous.widgetConfig,
          });
        else store.removeItem(current.id);
      }
      throw error;
    }
  }

  async function createInWidget(
    apply: NonNullable<typeof choice.value>['apply'],
    selectorId?: string,
  ): Promise<boolean> {
    try {
      const note = await notes.create((id) => {
        if (selectorId && (windows.isOpen?.(selectorId) === false || choice.value?.apply !== apply))
          return false;
        return placeCreatedNote(id, apply);
      });
      if (!note) return false;
      if (selectorId && choice.value?.apply === apply) windows.closeWindow(selectorId);
      openNoteWindow(windows, note.id);
      return true;
    } catch {
      fail();
      return false;
    }
  }

  function add(id: string) {
    const previous = store.layout;
    if (
      !store.addWidget(
        'stickyNote',
        'medium',
        { widgetType: 'stickyNote', mode: 'single', noteId: id },
        store.currentPage,
      )
    ) {
      fail();
      return false;
    }
    store.saveSnapshot(previous);
    showToast(t('notes.addedToDesktop'), { kind: 'success' });
    return true;
  }

  async function open(item: DesktopItem) {
    const config = readStickyNoteConfig(item.widgetConfig, item.widgetSize);
    await notes.init();
    if (
      config?.mode !== 'single' ||
      !notes.find(config.noteId) ||
      notes.find(config.noteId)?.deletedAt
    ) {
      change(item);
      return;
    }
    openNoteWindow(windows, config.noteId);
  }

  function action(item: DesktopItem) {
    change(item);
  }

  return { resolve, select, open, change, action, add, createInWidget };
}
