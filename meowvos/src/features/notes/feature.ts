import { defineAsyncComponent } from 'vue';
import type { FeatureApp } from '@/contracts/feature';
import type { FeatureWindowContext, WindowGateway } from '@/contracts/windows';
import { noteSummary } from '@/domain/note';
import { NOTES_APP } from '@/domain/systemApps';
import { showToast } from '@/shared/composables/useToast';
import { useWindowCommands } from '@/shared/windows/commands';
import { centredRect } from '@/shared/windows/geometry';
import { paperStyle } from './runtime/colors';
import { detailEditing } from './runtime/detailEditing';
import { useNotesStore } from './store';

export const NoteSelector = defineAsyncComponent(() => import('./components/NoteSelector.vue'));
const NotesTitleActions = defineAsyncComponent(() => import('./components/NotesTitleActions.vue'));
const NoteWindowActions = defineAsyncComponent(() => import('./components/NoteWindowActions.vue'));

export const notesFeature: FeatureApp = {
  id: 'notes',
  windows: [
    {
      id: 'notes',
      titleKey: 'notes.title',
      desktopApp: true,
      floating: true,
      placement: {
        aboveDock: true,
        maximizable: true,
        maximizeToFullscreen: true,
        minimum: { width: 640, height: 420 },
        initialRect: (area) => centredRect(1000, 680, area),
      },
      load: () => import('./NotesWindow.vue'),
      context: (context) => ({
        props: { context },
        titleAction: { component: NotesTitleActions, props: { context } },
      }),
    },
    {
      id: 'note-detail',
      titleKey: 'notes.emptyTitle',
      floating: true,
      instanceId: (noteId) => noteId && `note-detail:${noteId}`,
      stage: { key: NOTES_APP.id, icon: 'notes' },
      placement: {
        aboveDock: true,
        maximizable: true,
        pinned: true,
        maximizeToFullscreen: true,
        minimum: { width: 260, height: 180 },
        initialRect: (area) => centredRect(640, 480, area),
      },
      load: () => import('./NoteDetailWindow.vue'),
      context: (context) => {
        const notes = useNotesStore();
        const id = context.payloadId ?? '';
        const note = notes.find(id);
        const title = note ? noteSummary(note.content).title : '';
        const paper = note
          ? paperStyle(note.color, notes.canvas.get(note.id)?.opacity ?? 1)
          : undefined;
        return {
          title: title || context.t(note ? 'notes.emptyTitle' : 'notes.missing'),
          props: { context },
          headerStyle: paper && {
            ...paper,
            background:
              'var(--glass-reflection), color-mix(in srgb, var(--note-background) var(--note-glass-alpha, 80%), transparent)',
            WebkitBackdropFilter: 'blur(16px) saturate(var(--glass-saturation))',
            backdropFilter: 'blur(16px) saturate(var(--glass-saturation))',
            borderBottom: '1px solid color-mix(in srgb, var(--note-foreground) 10%, transparent)',
          },
          titleStyle: paper && { color: 'var(--note-foreground)' },
          tintedHeader: !!paper,
          titleAction: { component: NoteWindowActions, props: { context } },
          beforeClose: () => notes.save(id),
        };
      },
    },
  ],
};

export function openNoteWindow(windows: WindowGateway, id: string, widgetSourceId?: string) {
  detailEditing.set(`note-detail:${id}`, true);
  if (widgetSourceId) windows.openFeature?.('note-detail', id, widgetSourceId);
  else windows.openFeature?.('note-detail', id);
}

export function useNewNoteCommand(context: () => FeatureWindowContext) {
  const notes = useNotesStore();
  useWindowCommands(
    () => [
      {
        id: 'file.new-note',
        section: 'file',
        label: context().t('notes.new'),
        icon: 'add',
        enabled: notes.ready && !notes.failed,
        invoke: () => createNoteWindow(context()),
      },
    ],
    () => context().payloadId,
  );
}

export async function createNoteWindow({ id, t, windows }: FeatureWindowContext) {
  try {
    const note = await useNotesStore().create();
    if (note && windows.isOpen?.(id) !== false) openNoteWindow(windows, note.id);
  } catch {
    showToast(t('notes.saveFailed'), { kind: 'error' });
  }
}
