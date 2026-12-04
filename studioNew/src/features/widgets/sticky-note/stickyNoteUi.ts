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

export const noteColorOptions = (Object.keys(headerColors) as StickyNoteColor[]).map(value => ({
  value,
  color: headerColors[value],
  labelKey: `widget.stickyNote.color.${value}`,
}));

export function noteHeaderColor(item: DesktopItem): string {
  const config = item.widgetConfig;
  const color = config?.widgetType === 'stickyNote' ? config.color : undefined;
  return headerColors[color ?? 'yellow'] ?? headerColors.yellow;
}

export function noteTint(color: string, light: number, dark: number): string {
  return `light-dark(color-mix(in srgb, ${color} ${light}%, #fbfcff), color-mix(in srgb, ${color} ${dark}%, #1b222e))`;
}

export function noteWindowStyle(item: DesktopItem) {
  return {
    headerStyle: { background: noteTint(noteHeaderColor(item), 52, 28) },
    titleStyle: { color: 'var(--text)' },
    tintedHeader: true,
  };
}
