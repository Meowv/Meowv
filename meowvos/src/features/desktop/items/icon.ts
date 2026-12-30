import type { DesktopItem } from '@/domain/desktop';
import { isAllowedLinkUrl } from '@/shared/urlPolicy';
import { walk } from '../engine/layoutEngine';

export { fallbackColor, FOLDER_PREVIEW_LIMIT, folderPreviewNodes } from '@/shared/site-icons/icons';

export function folderCoverLinks(item: DesktopItem): DesktopItem[] {
  if (item.type !== 'folder' || !item.children) return [];
  return Array.from(walk(item.children)).filter(
    (child) => child.type === 'link' && isAllowedLinkUrl(child.url),
  );
}

export function compactFolderSide(count: number): 1 | 2 | 3 {
  return count < 4 ? 1 : count < 9 ? 2 : 3;
}
