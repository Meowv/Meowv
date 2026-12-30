import { isNoteId } from '@/domain/note';
import type { WidgetDefinition } from '../contract';

export const stickyNoteDefinition: WidgetDefinition<'stickyNote'> = {
  type: 'stickyNote',
  appId: 'app-notes',
  meta: {
    icon: 'notes',
    order: 50,
    keywords: ['notes', 'stickies', '便笺'],
    labelKey: 'widget.stickyNote',
    source: 'local',
  },
  card: () => import('./StickyNoteWidget.vue'),
  interaction: { contextMenuEdit: false },
  layout: { defaultSize: 'medium', sizes: ['small', 'medium', 'large'] },
  gallery: {
    presets: [
      { id: 'note-medium', size: 'medium' },
      { id: 'note-small', size: 'small' },
      { id: 'note-large', size: 'large' },
    ],
  },
  config: {
    // Gallery and desktop hosts supply the note reference before saving a widget.
    backupKeys: ['mode', 'noteId'],
    backupErrorField: (draft) => {
      if (draft.mode !== 'single') return 'mode';
      return isNoteId(draft.noteId) ? undefined : 'noteId';
    },
  },
};
