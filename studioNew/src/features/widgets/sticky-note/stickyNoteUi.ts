import type { DesktopItem } from '@/domain/desktop';
import type { StickyNoteColor } from '@/domain/widget';
import { reactive } from 'vue';

/** 参考实现的便签编辑器把色板藏在页眉开关之后。 */
export function createNoteWindowState() {
  return reactive({ colorPickerOpen: false });
}

export type NoteWindowState = ReturnType<typeof createNoteWindowState>;

const headerColors = {
  yellow: '#F9E547',
  pink: '#F48FB1',
  green: '#81C784',
  blue: '#64B5F6',
  purple: '#BA68C8',
  orange: '#FFB74D',
} satisfies Record<StickyNoteColor, string>;

export const noteColorOptions = Object.entries(headerColors).map(([value, color]) => ({
  value,
  color,
  labelKey: `widget.stickyNote.color.${value}`,
}));

export function noteHeaderColor(item: DesktopItem): string {
  const config = item.widgetConfig;
  const color = config?.widgetType === 'stickyNote' ? config.color : undefined;
  return headerColors[color ?? 'yellow'] ?? headerColors.yellow;
}

export function noteWindowStyle(item: DesktopItem) {
  return {
    headerStyle: { background: noteHeaderColor(item), borderBottom: '1px solid rgba(0,0,0,0.08)' },
    titleStyle: { color: 'rgba(0,0,0,0.5)' },
    tintedHeader: true,
  };
}
