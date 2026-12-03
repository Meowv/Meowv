import type { WidgetConfig, WidgetType } from './widget';

export type DesktopItemType = 'app' | 'link' | 'folder' | 'widget';

/** 组件尺寸预设。网格跨度定义在 `WIDGET_SIZE_MAP` 中。 */
export type WidgetSize = 'small' | 'medium' | 'large' | 'tall' | 'xlarge';

/** 各尺寸预设的网格跨度。 */
export const WIDGET_SIZE_MAP: Record<WidgetSize, { cols: number; rows: number }> = {
  small: { cols: 2, rows: 1 },
  medium: { cols: 2, rows: 2 },
  large: { cols: 4, rows: 2 },
  tall: { cols: 2, rows: 4 },
  xlarge: { cols: 4, rows: 4 },
};

/** 所有组件尺寸，按选择器展示顺序排列。 */
export const WIDGET_SIZES: readonly WidgetSize[] = ['small', 'medium', 'large', 'tall', 'xlarge'];

export interface DesktopItem {
  id: string;
  type: DesktopItemType;
  title: string;
  url?: string;
  icon?: string;
  iconColor?: string;
  children?: DesktopItem[];
  widgetType?: WidgetType;
  widgetSize?: WidgetSize;
  widgetConfig?: WidgetConfig;
  /** 0–100（含）；缺失或 100 表示完全不透明。 */
  widgetOpacity?: number;
}

export interface DesktopLayout {
  /** 有序页面；每页是有序列表，位置由顺序与跨度决定。 */
  pages: DesktopItem[][];
}

// 上限（与服务端 DesktopLimits 保持一致）
// ---------------------------------------------------------------------------

export const DESKTOP_LIMITS = {
  /** 便签最大长度（Unicode 码点）。 */
  maxStickyNoteCodePoints: 1000,
  /** 内存中最多保留的撤销快照数（从不持久化）。 */
  maxSnapshots: 10,
  /** 服务端接受的最大页数。 */
  maxPages: 100,
  /** 服务端接受的条目总数上限。 */
  maxItems: 5000,
  /** 最大文件夹嵌套深度；深度 1 表示桌面上的文件夹。 */
  maxFolderDepth: 8,
  /** 布局序列化后的最大字节数。 */
  maxLayoutJsonBytes: 2 * 1024 * 1024,
  minWidgetOpacity: 0,
  maxWidgetOpacity: 100,
} as const;
