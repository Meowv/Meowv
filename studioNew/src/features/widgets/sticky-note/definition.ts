import type { WidgetDefinition } from '../contract';
import { centredRect } from '@/shared/windows/geometry';
import { DESKTOP_LIMITS } from '@/domain/desktop';
import { clampStickyNoteContent, countCodePoints } from './content';
import { createNoteWindowState, noteColorOptions, noteWindowStyle } from './stickyNoteUi';
import NoteTitleAction from './NoteTitleAction.vue';

export const stickyNoteDefinition: WidgetDefinition<'stickyNote'> = {
  type: 'stickyNote',
  meta: {
    icon: 'notebook',
    order: 40,
    keywords: ['note', 'sticky', '备忘录'],
    labelKey: 'widget.stickyNote',
    source: 'local',
  },
  card: () => import('./StickyNoteWidget.vue'),
  detail: {
    load: () => import('./StickyNoteEditor.vue'),
    createState: createNoteWindowState,
    titleKey: 'widget.stickyNote',
    placement: {
      initialRect: (viewport) =>
        centredRect(520, Math.max(420, Math.round(viewport.height * 0.7)), viewport),
    },
    frame: (item) => ({ ...noteWindowStyle(item), titleAction: NoteTitleAction }),
  },
  layout: { defaultSize: 'medium', sizes: ['small', 'medium'] },
  config: {
    fields: [
      {
        key: 'content',
        kind: 'textarea',
        labelKey: 'widget.stickyNote.content',
        placeholderKey: 'widget.stickyNote.empty',
        maxLength: DESKTOP_LIMITS.maxStickyNoteCodePoints,
      },
      {
        key: 'color',
        kind: 'color',
        labelKey: 'widget.stickyNote.color',
        options: noteColorOptions,
      },
    ],
    default: () => ({ widgetType: 'stickyNote', content: '', color: 'yellow' }),
    normalize: (config) => {
      if (config.widgetType !== 'stickyNote' || typeof config.content !== 'string') return config;
      const content = clampStickyNoteContent(config.content);
      return content === config.content ? config : { ...config, content };
    },
    backupErrorField: (draft) =>
      countCodePoints(String(draft.content ?? '')) > DESKTOP_LIMITS.maxStickyNoteCodePoints
        ? 'content'
        : undefined,
  },
};
