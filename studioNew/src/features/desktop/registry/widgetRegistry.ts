import type { StickyNoteColor, WidgetSize, WidgetType } from '@/types/desktop'

/**
 * Widget registry.
 *
 * One entry per retained widget type — exactly 15, no `aiAgent`. Everything the picker, the
 * renderer and the config panel need lives here, so adding a widget never means editing three
 * switch statements.
 *
 * Sizes are the **real** supported sizes from `AddWidgetModal.tsx:33-170` (see
 * `docs/baseline/behavior.md` §2). `itTools` and `calculator` are `small` only — offering a size the
 * original never allowed would change the layout language.
 */

export const STICKY_NOTE_COLORS = {
  yellow: '#e6c85a',
  pink: '#d678a0',
  green: '#5abe8c',
  blue: '#5a96dc',
  purple: '#9678dc',
  orange: '#e69650',
} satisfies Record<StickyNoteColor, string>

export type WidgetCategory = 'datetime' | 'life' | 'productivity' | 'news'

export interface WidgetCategoryMeta {
  id: WidgetCategory
  /** Translation key for the category label. */
  labelKey: string
  icon: string
}

export const WIDGET_CATEGORIES: readonly WidgetCategoryMeta[] = [
  { id: 'datetime', labelKey: 'widget.category.datetime', icon: '🕐' },
  { id: 'life', labelKey: 'widget.category.life', icon: '🌤️' },
  { id: 'productivity', labelKey: 'widget.category.productivity', icon: '🛠️' },
  { id: 'news', labelKey: 'widget.category.news', icon: '📰' },
]

/** A single editable configuration field, rendered by `WidgetConfigPanel`. */
export type ConfigField =
  | { key: string; kind: 'text'; labelKey: string; placeholderKey?: string; maxLength?: number }
  | { key: string; kind: 'select'; labelKey: string; options: Array<{ value: string; labelKey: string }> }
  | { key: string; kind: 'datetime'; labelKey: string }
  | { key: string; kind: 'color'; labelKey: string; options: string[] }
  | { key: string; kind: 'currency-pairs'; labelKey: string }
  | { key: string; kind: 'stock-list'; labelKey: string }

export interface WidgetDefinition {
  type: WidgetType
  /** Emoji shown in the picker, matching the original's category icons. */
  icon: string
  category: WidgetCategory
  /** Translation key for the widget name. */
  labelKey: string
  /** Default widget size when added from the picker. */
  defaultSize: WidgetSize
  sizes: readonly WidgetSize[]
  /** Fields the config panel renders. Empty means "no configuration". */
  configFields: readonly ConfigField[]
  /** True when the widget has a detail surface in addition to its tile. */
  hasDetail: boolean
  /**
   * Where the data comes from. `remote` widgets go through a provider and must show
   * loading/empty/error states; `local` widgets compute everything in the browser.
   */
  source: 'local' | 'remote' | 'platform'
}

/**
 * The 15 retained widgets. Order follows the original picker so the gallery reads the same.
 */
export const WIDGET_REGISTRY: readonly WidgetDefinition[] = [
  {
    type: 'calendar',
    icon: '📅',
    category: 'datetime',
    labelKey: 'widget.calendar',
    defaultSize: 'medium',
    sizes: ['small', 'medium'],
    configFields: [],
    hasDetail: true,
    source: 'local',
  },
  {
    type: 'clock',
    icon: '🕐',
    category: 'datetime',
    labelKey: 'widget.clock',
    defaultSize: 'medium',
    sizes: ['small', 'medium'],
    configFields: [
      {
        key: 'timezone',
        kind: 'select',
        labelKey: 'widget.clock.timezone',
        options: [
          { value: '', labelKey: 'widget.clock.tzLocal' },
          { value: 'Asia/Shanghai', labelKey: 'widget.clock.tzShanghai' },
          { value: 'Asia/Tokyo', labelKey: 'widget.clock.tzTokyo' },
          { value: 'Europe/London', labelKey: 'widget.clock.tzLondon' },
          { value: 'Europe/Paris', labelKey: 'widget.clock.tzParis' },
          { value: 'America/New_York', labelKey: 'widget.clock.tzNewYork' },
          { value: 'America/Los_Angeles', labelKey: 'widget.clock.tzLosAngeles' },
          { value: 'UTC', labelKey: 'widget.clock.tzUtc' },
        ],
      },
    ],
    hasDetail: false,
    source: 'local',
  },
  {
    type: 'countdown',
    icon: '⏱️',
    category: 'datetime',
    labelKey: 'widget.countdown',
    defaultSize: 'medium',
    sizes: ['small', 'medium'],
    configFields: [
      { key: 'eventName', kind: 'text', labelKey: 'widget.countdown.eventName', maxLength: 40 },
      { key: 'targetDate', kind: 'datetime', labelKey: 'widget.countdown.targetDate' },
    ],
    hasDetail: false,
    source: 'local',
  },
  {
    type: 'weather',
    icon: '🌤️',
    category: 'life',
    labelKey: 'widget.weather',
    defaultSize: 'medium',
    sizes: ['small', 'medium'],
    configFields: [
      { key: 'city', kind: 'text', labelKey: 'widget.weather.city', placeholderKey: 'widget.weather.cityAuto', maxLength: 40 },
      {
        key: 'unit',
        kind: 'select',
        labelKey: 'widget.weather.unit',
        options: [
          { value: 'C', labelKey: 'widget.weather.celsius' },
          { value: 'F', labelKey: 'widget.weather.fahrenheit' },
        ],
      },
    ],
    hasDetail: false,
    source: 'remote',
  },
  {
    type: 'stock',
    icon: '📈',
    category: 'life',
    labelKey: 'widget.stock',
    defaultSize: 'medium',
    sizes: ['small', 'medium'],
    configFields: [{ key: 'watchlist', kind: 'stock-list', labelKey: 'widget.stock.watchlist' }],
    hasDetail: true,
    source: 'remote',
  },
  {
    type: 'exchangeRate',
    icon: '💱',
    category: 'life',
    labelKey: 'widget.exchangeRate',
    defaultSize: 'medium',
    sizes: ['small', 'medium'],
    configFields: [{ key: 'pairs', kind: 'currency-pairs', labelKey: 'widget.exchangeRate.pairs' }],
    hasDetail: true,
    source: 'remote',
  },
  {
    type: 'systemMonitor',
    icon: '🖥️',
    category: 'productivity',
    labelKey: 'widget.systemMonitor',
    defaultSize: 'medium',
    sizes: ['small', 'medium'],
    configFields: [],
    hasDetail: false,
    source: 'platform',
  },
  {
    type: 'itTools',
    icon: '🛠️',
    category: 'productivity',
    labelKey: 'widget.itTools',
    defaultSize: 'small',
    // The original only offers `small`; the real UI is the embedded tools window.
    sizes: ['small'],
    configFields: [],
    hasDetail: true,
    source: 'local',
  },
  {
    type: 'stickyNote',
    icon: '📝',
    category: 'productivity',
    labelKey: 'widget.stickyNote',
    defaultSize: 'medium',
    sizes: ['small', 'medium'],
    configFields: [
      { key: 'content', kind: 'text', labelKey: 'widget.stickyNote.content', maxLength: 1000 },
      {
        key: 'color',
        kind: 'color',
        labelKey: 'widget.stickyNote.color',
        options: Object.keys(STICKY_NOTE_COLORS),
      },
    ],
    hasDetail: true,
    source: 'local',
  },
  {
    type: 'calculator',
    icon: '🧮',
    category: 'productivity',
    labelKey: 'widget.calculator',
    defaultSize: 'small',
    sizes: ['small'],
    configFields: [],
    hasDetail: false,
    source: 'local',
  },
  {
    type: 'githubTrending',
    icon: '🐙',
    category: 'news',
    labelKey: 'widget.githubTrending',
    defaultSize: 'tall',
    sizes: ['medium', 'large', 'tall', 'xlarge'],
    configFields: [
      {
        key: 'language',
        kind: 'select',
        labelKey: 'widget.trending.language',
        options: [
          { value: '', labelKey: 'widget.trending.allLanguages' },
          { value: 'typescript', labelKey: 'widget.trending.ts' },
          { value: 'python', labelKey: 'widget.trending.py' },
          { value: 'go', labelKey: 'widget.trending.go' },
          { value: 'rust', labelKey: 'widget.trending.rs' },
          { value: 'java', labelKey: 'widget.trending.java' },
        ],
      },
      {
        key: 'since',
        kind: 'select',
        labelKey: 'widget.trending.since',
        options: [
          { value: 'daily', labelKey: 'widget.trending.daily' },
          { value: 'weekly', labelKey: 'widget.trending.weekly' },
          { value: 'monthly', labelKey: 'widget.trending.monthly' },
        ],
      },
    ],
    hasDetail: true,
    source: 'remote',
  },
  {
    type: 'bilibiliHot',
    icon: '📺',
    category: 'news',
    labelKey: 'widget.bilibiliHot',
    defaultSize: 'medium',
    sizes: ['medium', 'large', 'tall', 'xlarge'],
    configFields: [],
    hasDetail: true,
    source: 'remote',
  },
  {
    type: 'xiaohongshuHot',
    icon: '📕',
    category: 'news',
    labelKey: 'widget.xiaohongshuHot',
    defaultSize: 'medium',
    sizes: ['medium', 'large', 'tall', 'xlarge'],
    configFields: [],
    hasDetail: true,
    source: 'remote',
  },
  {
    type: 'weiboHot',
    icon: '🔥',
    category: 'news',
    labelKey: 'widget.weiboHot',
    defaultSize: 'medium',
    sizes: ['medium', 'large', 'tall', 'xlarge'],
    configFields: [],
    hasDetail: true,
    source: 'remote',
  },
  {
    type: 'bbcNews',
    icon: '📰',
    category: 'news',
    labelKey: 'widget.bbcNews',
    defaultSize: 'medium',
    sizes: ['medium', 'large', 'tall', 'xlarge'],
    configFields: [],
    hasDetail: true,
    source: 'remote',
  },
]

/** Fast lookup by type. */
const BY_TYPE = new Map<WidgetType, WidgetDefinition>(WIDGET_REGISTRY.map((definition) => [definition.type, definition]))

export function getWidgetDefinition(type: WidgetType): WidgetDefinition | undefined {
  return BY_TYPE.get(type)
}

/** Widgets in a category, in registry order. */
export function widgetsByCategory(category: WidgetCategory): WidgetDefinition[] {
  return WIDGET_REGISTRY.filter((definition) => definition.category === category)
}

/** Builds the default config for a widget type, applying the given size. */
export function createDefaultConfig(type: WidgetType): Record<string, unknown> {
  switch (type) {
    case 'stickyNote':
      return { widgetType: type, content: '', color: 'blue' }
    case 'countdown':
      return {
        widgetType: type,
        eventName: '',
        // 30 days out, the original's default horizon.
        targetDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
      }
    case 'weather':
      return { widgetType: type, city: '', unit: 'C' }
    case 'clock':
      return { widgetType: type, timezone: '' }
    case 'stock':
      return { widgetType: type, watchlist: [] }
    case 'exchangeRate':
      return { widgetType: type, pairs: [] }
    case 'githubTrending':
      return { widgetType: type, language: '', since: 'daily' }
    default:
      return { widgetType: type }
  }
}

/** True when the registry supports this size for this type. */
export function supportsSize(type: WidgetType, size: WidgetSize): boolean {
  return BY_TYPE.get(type)?.sizes.includes(size) ?? false
}
