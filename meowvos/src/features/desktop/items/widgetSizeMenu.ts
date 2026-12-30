import type { DesktopItem, WidgetSize } from '@/domain/desktop';
import { FOLDER_SIZES } from '@/domain/desktop';
import { getWidgetDefinition, supportsSize, widgetSizeLabel } from '@/features/widgets';
import type { MenuEntry } from '@/shared/ui/contextMenu';

type Translate = (key: string, params?: Record<string, string | number>) => string;

export function buildWidgetSizeMenu(item: DesktopItem, t: Translate): MenuEntry[] {
  const folder = item.type === 'folder';
  const definition = item.type === 'widget' ? getWidgetDefinition(item.widgetType) : undefined;
  const sizes = folder ? FOLDER_SIZES : definition?.layout.sizes;
  if (!sizes || sizes.length < 2) return [];

  const currentSize = item.widgetSize ?? (folder ? undefined : 'medium');
  const options: MenuEntry[] = sizes.map((size) => ({
    id: `size:${size}`,
    label: widgetSizeLabel(size),
    checked: size === currentSize,
  }));
  if (folder)
    options.unshift({ id: 'size:reset', label: '1x1', checked: currentSize === undefined });
  return [{ id: 'layout', label: t('widget.gallery.size'), divider: true, grid: options }];
}

/** 从菜单 id 解析出合法尺寸；非尺寸项或该组件不支持的尺寸返回 null。 */
export function widgetSizeFromMenuId(id: string, item: DesktopItem): WidgetSize | null {
  if (!id.startsWith('size:')) return null;
  const size = id.slice(5) as WidgetSize;
  if (item.type === 'folder') return FOLDER_SIZES.includes(size) ? size : null;
  if (item.type !== 'widget' || !item.widgetType) return null;
  return supportsSize(item.widgetType, size) ? size : null;
}
