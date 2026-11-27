/**
 * Core desktop data contract.
 *
 * Field-for-field equivalent to the original layout store types so a layout exported by the old
 * frontend imports without transformation, and so the API contract has an exact client mirror.
 *
 * Two deliberate differences from the original:
 *   1. `WidgetConfig` has no `aiAgent` member — AI is out of scope.
 *   2. `DesktopItem` may carry `unknownFields`, the client-side counterpart of the server's
 *      `[JsonExtensionData]`, so a round-trip never drops fields this version does not model.
 */

/** The four desktop entry kinds. */
export type DesktopItemType = 'app' | 'link' | 'folder' | 'widget'

/** The 15 retained widget types. */
export type WidgetType =
  | 'calendar'
  | 'weather'
  | 'countdown'
  | 'systemMonitor'
  | 'clock'
  | 'itTools'
  | 'stickyNote'
  | 'stock'
  | 'exchangeRate'
  | 'calculator'
  | 'githubTrending'
  | 'bilibiliHot'
  | 'xiaohongshuHot'
  | 'weiboHot'
  | 'bbcNews'

/** Widget size presets. Grid spans are defined in `WIDGET_SIZE_MAP`. */
export type WidgetSize = 'small' | 'medium' | 'large' | 'tall' | 'xlarge'

/** Grid span for each size preset. */
export const WIDGET_SIZE_MAP: Record<WidgetSize, { cols: number; rows: number }> = {
  small: { cols: 2, rows: 1 },
  medium: { cols: 2, rows: 2 },
  large: { cols: 4, rows: 2 },
  tall: { cols: 2, rows: 4 },
  xlarge: { cols: 4, rows: 4 },
}

/** Every widget size, in the order the picker presents them. */
export const WIDGET_SIZES: readonly WidgetSize[] = ['small', 'medium', 'large', 'tall', 'xlarge']

// ---------------------------------------------------------------------------
// Per-widget configuration (discriminated union on `widgetType`)
// ---------------------------------------------------------------------------

export interface CalendarWidgetConfig {
  widgetType: 'calendar'
}

export interface WeatherWidgetConfig {
  widgetType: 'weather'
  /** City name; empty or absent means auto-detect via IP geolocation. */
  city?: string
  /** Temperature unit. Absent means provider default (C). */
  unit?: 'C' | 'F'
}

export interface CountdownWidgetConfig {
  widgetType: 'countdown'
  /** ISO 8601 target date/time. */
  targetDate: string
  eventName: string
}

export interface SystemMonitorWidgetConfig {
  widgetType: 'systemMonitor'
}

export interface ClockWidgetConfig {
  widgetType: 'clock'
  /** IANA timezone id; empty or absent means browser-local time. */
  timezone?: string
}

export interface ItToolsWidgetConfig {
  widgetType: 'itTools'
}

export type StickyNoteColor = 'yellow' | 'pink' | 'green' | 'blue' | 'purple' | 'orange'

export interface StickyNoteWidgetConfig {
  widgetType: 'stickyNote'
  /** Plain text. Capped at 1000 Unicode code points. */
  content?: string
  color?: StickyNoteColor
}

export type StockMarket = 'US' | 'HK' | 'CN'

export interface StockItem {
  /** Yahoo Finance symbol, e.g. `AAPL`, `0700.HK`, `600519.SS`. */
  symbol: string
  name: string
  market: StockMarket
}

export interface StockWidgetConfig {
  widgetType: 'stock'
  watchlist?: StockItem[]
}

export interface ExchangeRatePair {
  /** Base currency code, e.g. `USD`. */
  from: string
  /** Quote currency code, e.g. `CNY`. */
  to: string
}

export interface ExchangeRateWidgetConfig {
  widgetType: 'exchangeRate'
  pairs?: ExchangeRatePair[]
}

export interface CalculatorWidgetConfig {
  widgetType: 'calculator'
}

export interface GithubTrendingWidgetConfig {
  widgetType: 'githubTrending'
  language?: string
  since?: string
}

export interface BilibiliHotWidgetConfig {
  widgetType: 'bilibiliHot'
}

export interface XiaohongshuHotWidgetConfig {
  widgetType: 'xiaohongshuHot'
}

export interface WeiboHotWidgetConfig {
  widgetType: 'weiboHot'
}

export interface BbcNewsWidgetConfig {
  widgetType: 'bbcNews'
}

export type WidgetConfig =
  | CalendarWidgetConfig
  | WeatherWidgetConfig
  | CountdownWidgetConfig
  | SystemMonitorWidgetConfig
  | ClockWidgetConfig
  | ItToolsWidgetConfig
  | StickyNoteWidgetConfig
  | StockWidgetConfig
  | ExchangeRateWidgetConfig
  | CalculatorWidgetConfig
  | GithubTrendingWidgetConfig
  | BilibiliHotWidgetConfig
  | XiaohongshuHotWidgetConfig
  | WeiboHotWidgetConfig
  | BbcNewsWidgetConfig

/** Runtime list of accepted discriminators, used by validators and the migration. */
export const WIDGET_TYPES: readonly WidgetType[] = [
  'calendar',
  'weather',
  'countdown',
  'systemMonitor',
  'clock',
  'itTools',
  'stickyNote',
  'stock',
  'exchangeRate',
  'calculator',
  'githubTrending',
  'bilibiliHot',
  'xiaohongshuHot',
  'weiboHot',
  'bbcNews',
]

// ---------------------------------------------------------------------------
// Items and layout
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
  /** 0–100 inclusive; absent or 100 means fully opaque. */
  widgetOpacity?: number
  /** Fields carried through from an imported layout that this version does not model. */
  unknownFields?: Record<string, unknown>
}

export interface DesktopLayout {
  /** Ordered pages; each page is an ordered list. Position derives from order and span. */
  pages: DesktopItem[][]
  dock: DesktopItem[]
}

/** Wire envelope of `GET/PUT /api/studio/layout`. */
export interface LayoutEnvelope {
  layout: DesktopLayout | null
  /** Wire name is snake_case, matching the API envelope. */
  updated_at: string | null
  /** Monotonic revision for optimistic concurrency; 0 means nothing stored. */
  revision: number
  /** True when a layout row exists. Never infer this from `layout === null`. */
  exists: boolean
}

// ---------------------------------------------------------------------------
// Limits (mirror of the server's DesktopLimits)
// ---------------------------------------------------------------------------

export const DESKTOP_LIMITS = {
  /** Maximum dock entries. */
  maxDockItems: 15,
  /** Maximum sticky-note length in Unicode code points. */
  maxStickyNoteCodePoints: 1000,
  /** Maximum undo snapshots kept in memory (never persisted). */
  maxSnapshots: 10,
  /** Maximum pages accepted by the server. */
  maxPages: 100,
  /** Maximum total item count accepted by the server. */
  maxItems: 5000,
  /** Maximum folder nesting depth; depth 1 is a folder on the desktop. */
  maxFolderDepth: 8,
  /** Maximum serialized layout size, in bytes. */
  maxLayoutJsonBytes: 2 * 1024 * 1024,
  minWidgetOpacity: 0,
  maxWidgetOpacity: 100,
} as const

/** Counts Unicode code points the way the original `Array.from(value).length` did. */
export function countCodePoints(value: string): number {
  return Array.from(value).length
}

/** Clamps note content to the maximum length, counting code points (emoji count as one). */
export function clampStickyNoteContent(
  value: string,
  max: number = DESKTOP_LIMITS.maxStickyNoteCodePoints,
): string {
  const chars = Array.from(value)
  if (chars.length <= max) return value
  return chars.slice(0, max).join('')
}
