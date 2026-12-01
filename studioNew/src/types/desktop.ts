/**
 * 桌面核心数据契约。
 *
 * 字段与原布局 store 类型一一对应，旧前端导出的布局无需转换即可导入，
 * API 契约也有精确的客户端镜像。
 *
 * 与原实现有两处刻意差异：
 *   1. `WidgetConfig` 不含 `aiAgent` 成员 —— AI 不在范围内。
 *   2. `DesktopItem` 可带 `unknownFields`，对应服务端 `[JsonExtensionData]`，
 *      使往返不会丢失本版本未建模的字段。
 */

/** 桌面条目四种类型。 */
export type DesktopItemType = 'app' | 'link' | 'folder' | 'widget'

/** 支持的桌面组件类型。 */
export type WidgetType =
  | 'calendar'
  | 'weather'
  | 'countdown'
  | 'clock'
  | 'stickyNote'
  | 'calculator'
  | 'githubTrending'
  | 'bilibiliHot'
  | 'weiboHot'

/** 组件尺寸预设。网格跨度定义在 `WIDGET_SIZE_MAP` 中。 */
export type WidgetSize = 'small' | 'medium' | 'large' | 'tall' | 'xlarge'

/** 各尺寸预设的网格跨度。 */
export const WIDGET_SIZE_MAP: Record<WidgetSize, { cols: number; rows: number }> = {
  small: { cols: 2, rows: 1 },
  medium: { cols: 2, rows: 2 },
  large: { cols: 4, rows: 2 },
  tall: { cols: 2, rows: 4 },
  xlarge: { cols: 4, rows: 4 },
}

/** 所有组件尺寸，按选择器展示顺序排列。 */
export const WIDGET_SIZES: readonly WidgetSize[] = ['small', 'medium', 'large', 'tall', 'xlarge']

// ---------------------------------------------------------------------------
// 各组件配置（以 `widgetType` 作判别字段的联合类型）
// ---------------------------------------------------------------------------

interface CalendarWidgetConfig {
  widgetType: 'calendar'
}

export interface WeatherWidgetConfig {
  widgetType: 'weather'
  /** 城市名；为空或缺失表示通过 IP 定位自动检测。 */
  city?: string
  /** 温度单位。缺失表示使用 provider 默认值（C）。 */
  unit?: 'C' | 'F'
}

export interface CountdownWidgetConfig {
  widgetType: 'countdown'
  /** ISO 8601 目标日期时间。 */
  targetDate: string
  eventName: string
}

export interface ClockWidgetConfig {
  widgetType: 'clock'
  /** IANA 时区 id；为空或缺失表示使用浏览器本地时间。 */
  timezone?: string
}

export type StickyNoteColor = 'yellow' | 'pink' | 'green' | 'blue' | 'purple' | 'orange'

export interface StickyNoteWidgetConfig {
  widgetType: 'stickyNote'
  /** 纯文本，上限为 1000 个 Unicode 码点。 */
  content?: string
  color?: StickyNoteColor
}

interface CalculatorWidgetConfig {
  widgetType: 'calculator'
}

export interface GithubTrendingWidgetConfig {
  widgetType: 'githubTrending'
  language?: string
  since?: string
}

interface BilibiliHotWidgetConfig {
  widgetType: 'bilibiliHot'
}

interface WeiboHotWidgetConfig {
  widgetType: 'weiboHot'
}

export type WidgetConfig =
  | CalendarWidgetConfig
  | WeatherWidgetConfig
  | CountdownWidgetConfig
  | ClockWidgetConfig
  | StickyNoteWidgetConfig
  | CalculatorWidgetConfig
  | GithubTrendingWidgetConfig
  | BilibiliHotWidgetConfig
  | WeiboHotWidgetConfig

/** 运行时可接受的判别值列表，供校验器与迁移使用。 */
export const WIDGET_TYPES: readonly WidgetType[] = [
  'calendar',
  'weather',
  'countdown',
  'clock',
  'stickyNote',
  'calculator',
  'githubTrending',
  'bilibiliHot',
  'weiboHot',
]

/** 仅为读取旧布局与备份而保留的判别值。 */
export function isRetiredWidgetType(value: unknown): boolean {
  return value === 'stock' || value === 'exchangeRate' || value === 'xiaohongshuHot' || value === 'systemMonitor' ||
    value === 'itTools' || value === 'bbcNews'
}

export function isRetiredAppId(value: unknown): boolean {
  return value === 'app-bookmarks' || value === 'app-history'
}

// ---------------------------------------------------------------------------
// 项与布局
// ---------------------------------------------------------------------------

export interface DesktopItem {
  id: string
  type: DesktopItemType
  title: string
  url?: string
  icon?: string
  iconColor?: string
  children?: DesktopItem[]
  widgetType?: WidgetType
  widgetSize?: WidgetSize
  widgetConfig?: WidgetConfig
  /** 0–100（含）；缺失或 100 表示完全不透明。 */
  widgetOpacity?: number
  /** 从导入布局中带出、本版本未建模的字段。 */
  unknownFields?: Record<string, unknown>
}

export interface DesktopLayout {
  /** 有序页面；每页是有序列表，位置由顺序与跨度决定。 */
  pages: DesktopItem[][]
  dock: DesktopItem[]
}

/** `GET/PUT /api/studio/layout` 的线上信封。 */
export interface LayoutEnvelope {
  layout: DesktopLayout | null
  /** 线上字段名为 snake_case，与 API 信封一致。 */
  updated_at: string | null
  /** 单调递增的修订号，用于乐观并发；0 表示尚无存储内容。 */
  revision: number
  /** 是否存在布局记录。不要从 `layout === null` 推断。 */
  exists: boolean
}

// ---------------------------------------------------------------------------
// 上限（与服务端 DesktopLimits 保持一致）
// ---------------------------------------------------------------------------

export const DESKTOP_LIMITS = {
  /** Dock 条目最大数量。 */
  maxDockItems: 15,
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
} as const

/** 按原实现 `Array.from(value).length` 的方式统计 Unicode 码点。 */
export function countCodePoints(value: string): number {
  return Array.from(value).length
}

/** 把便签内容截断到最大长度，按码点计数（emoji 算一个）。 */
export function clampStickyNoteContent(
  value: string,
  max: number = DESKTOP_LIMITS.maxStickyNoteCodePoints,
): string {
  const chars = Array.from(value)
  if (chars.length <= max) return value
  return chars.slice(0, max).join('')
}
