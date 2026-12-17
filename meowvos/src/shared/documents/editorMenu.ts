import type { MenuEntry } from '@/shared/ui/contextMenu';

export interface EditorFileAction extends Omit<MenuEntry, 'children' | 'grid'> {
  run: (trigger: HTMLElement) => void;
}
