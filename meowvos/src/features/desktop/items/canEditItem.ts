import type { DesktopItem } from '@/domain/desktop';
import { isWidgetConfigurable } from '@/features/widgets';

export function canEditItem(item: DesktopItem): boolean {
  return item.type === 'widget' ? isWidgetConfigurable(item) : item.type !== 'app';
}
