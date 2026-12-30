import type { WidgetConfig, WidgetType } from './widget';

export type DesktopItemType = 'app' | 'link' | 'folder' | 'widget';

/** 组件尺寸预设。网格跨度定义在 `WIDGET_SIZE_MAP` 中。 */
export type WidgetSize =
  'mini' | 'small' | 'medium' | 'large' | 'tall' | 'xlarge' | 'slim' | 'portrait';

/** 各尺寸预设的网格跨度。 */
export const WIDGET_SIZE_MAP: Record<WidgetSize, { cols: number; rows: number }> = {
  mini: { cols: 1, rows: 1 },
  small: { cols: 2, rows: 1 },
  medium: { cols: 2, rows: 2 },
  large: { cols: 4, rows: 2 },
  tall: { cols: 2, rows: 4 },
  xlarge: { cols: 4, rows: 4 },
  slim: { cols: 1, rows: 2 },
  portrait: { cols: 2, rows: 3 },
};

/** 所有组件尺寸，按选择器展示顺序排列。 */
export const WIDGET_SIZES: readonly WidgetSize[] = [
  'mini',
  'small',
  'medium',
  'large',
  'tall',
  'xlarge',
  'slim',
  'portrait',
];

/**
 * 跨列/跨行类名必须是字面量，Tailwind 扫描器看不到模板拼出的类名。
 * widget 外框与自定义尺寸的文件夹共用这份映射。
 */
export const WIDGET_SPAN_CLASS: Record<WidgetSize, string> = {
  mini: 'col-span-1 row-span-1',
  small: 'col-span-2 row-span-1',
  medium: 'col-span-2 row-span-2',
  large: 'col-span-4 row-span-2',
  tall: 'col-span-2 row-span-4',
  xlarge: 'col-span-4 row-span-4',
  slim: 'col-span-1 row-span-2',
  portrait: 'col-span-2 row-span-3',
};

/** 文件夹可用的尺寸；1×1 用「未设置 widgetSize」表示。 */
export const FOLDER_SIZES: readonly WidgetSize[] = ['slim', 'small', 'medium', 'portrait', 'tall'];

/**
 * 文件夹内部预览网格。窄高与宽扁布局分别沿纵向和横向排开。
 * 未设置尺寸的 1×1 文件夹使用 3×3 小格预览。
 */
export const FOLDER_PREVIEW_GRID: Record<
  Exclude<WidgetSize, 'mini'>,
  { cols: number; rows: number }
> = {
  small: { cols: 3, rows: 1 },
  slim: { cols: 1, rows: 3 },
  medium: { cols: 2, rows: 2 },
  portrait: { cols: 2, rows: 3 },
  tall: { cols: 2, rows: 4 },
  large: { cols: 4, rows: 2 },
  xlarge: { cols: 4, rows: 4 },
};

/**
 * 桌面分页轴。属于显示偏好，不是布局数据：两种方向共享同一份 `DesktopLayout`。
 */
export const DESKTOP_SCROLL_DIRECTIONS = ['horizontal', 'vertical'] as const;
export type DesktopScrollDirection = (typeof DESKTOP_SCROLL_DIRECTIONS)[number];
export const DEFAULT_DESKTOP_SCROLL_DIRECTION: DesktopScrollDirection = 'horizontal';

/** 缺失或非法值一律回落到横向，旧用户升级后无感。 */
export function normalizeDesktopScrollDirection(value: unknown): DesktopScrollDirection {
  return value === 'vertical' ? 'vertical' : DEFAULT_DESKTOP_SCROLL_DIRECTION;
}

/** 以桌面网格左上角为原点，行列均从零开始。 */
export interface DesktopPosition {
  col: number;
  row: number;
}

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
  position?: DesktopPosition;
  /** 0–100（含）；缺失或 100 表示完全不透明。 */
  widgetOpacity?: number;
}

export interface DesktopLayout {
  /** 有序页面。无手动位置的项目按原顺序及跨度自动落位。 */
  pages: DesktopItem[][];
}

// 上限（与服务端 DesktopLimits 保持一致）
// ---------------------------------------------------------------------------

export const DESKTOP_LIMITS = {
  /** 内存中最多保留的撤销快照数（从不持久化）。 */
  maxSnapshots: 10,
  /** 服务端接受的最大页数。 */
  maxPages: 100,
  maxGridColumn: 11,
  maxGridRow: 999,
  /** 服务端接受的条目总数上限。 */
  maxItems: 5000,
  /** 最大文件夹嵌套深度；深度 1 表示桌面上的文件夹。 */
  maxFolderDepth: 8,
  /** 布局序列化后的最大字节数。 */
  maxLayoutJsonBytes: 2 * 1024 * 1024,
  minWidgetOpacity: 0,
  maxWidgetOpacity: 100,
} as const;

export function isDesktopPosition(value: unknown): value is DesktopPosition {
  if (value === null || typeof value !== 'object' || !('col' in value) || !('row' in value))
    return false;
  return (
    typeof value.col === 'number' &&
    Number.isInteger(value.col) &&
    value.col >= 0 &&
    value.col <= DESKTOP_LIMITS.maxGridColumn &&
    typeof value.row === 'number' &&
    Number.isInteger(value.row) &&
    value.row >= 0 &&
    value.row <= DESKTOP_LIMITS.maxGridRow
  );
}
