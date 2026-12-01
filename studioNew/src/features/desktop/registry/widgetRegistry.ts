import { WIDGET_SIZE_MAP, type StickyNoteColor, type WidgetSize, type WidgetType } from '@/types/desktop'

/** 参考 `sizeLabel`：先显示行，再显示列，如“宽 (2×4)”。 */
export function widgetSizeLabel(size: WidgetSize, t: (key: string) => string): string {
  const { cols, rows } = WIDGET_SIZE_MAP[size]
  return `${t('widget.size.' + size)} (${rows}×${cols})`
}

/**
 * 组件注册表。
 *
 * 每种保留的组件一项 —— 当前 9 种，不含 `aiAgent`、`itTools` 或 `bbcNews`。
 * 选择器、渲染器和配置面板所需的一切都在这里，新增组件无需修改三处 switch。
 *
 * 尺寸取自 `AddWidgetModal.tsx:33-170`（见 `docs/baseline/behavior.md` §2）的真实支持值。
 * `calculator` 仅支持 `small`；提供原实现不允许的尺寸会改变布局语言。
 */

export const STICKY_NOTE_COLORS = {
  yellow: '#e6c85a',
  pink: '#d678a0',
  green: '#5abe8c',
  blue: '#5a96dc',
  purple: '#9678dc',
  orange: '#e69650',
} satisfies Record<StickyNoteColor, string>

type WidgetCategory = 'datetime' | 'life' | 'productivity' | 'news'

interface WidgetCategoryMeta {
  id: WidgetCategory
  /** 分类标签的翻译键。 */
  labelKey: string
  icon: string
}

export const WIDGET_CATEGORIES: readonly WidgetCategoryMeta[] = [
  { id: 'datetime', labelKey: 'widget.category.datetime', icon: '🕐' },
  { id: 'life', labelKey: 'widget.category.life', icon: '🌤️' },
  { id: 'productivity', labelKey: 'widget.category.productivity', icon: '🛠️' },
  { id: 'news', labelKey: 'widget.category.news', icon: '📰' },
]

/** 一个可编辑配置项，由 `WidgetConfigPanel` 渲染。 */
export type ConfigField =
  | { key: string; kind: 'text'; labelKey: string; placeholderKey?: string; maxLength?: number }
  | { key: string; kind: 'select'; labelKey: string; options: Array<{ value: string; labelKey: string }> }
  | { key: string; kind: 'datetime' | 'timezone'; labelKey: string }
  | { key: string; kind: 'color'; labelKey: string; options: string[] }

export interface WidgetDefinition {
  type: WidgetType
  /** 选择器中显示的 emoji，与原实现的分类图标一致。 */
  icon: string
  category: WidgetCategory
  /** 组件名称的翻译键。 */
  labelKey: string
  /** 从选择器添加时的默认尺寸。 */
  defaultSize: WidgetSize
  sizes: readonly WidgetSize[]
  /** 配置面板渲染的字段；空数组表示“无需配置”。 */
  configFields: readonly ConfigField[]
  /** 除磁贴外是否还有详情界面。 */
  hasDetail: boolean
  /**
   * 数据来源。`remote` 组件经由 provider 获取，必须展示加载/空/错误状态；
   * `local` 组件全部在浏览器内计算。
   */
  source: 'local' | 'remote' | 'platform'
}

/**
 * 支持的组件。顺序沿用原选择器，使画廊读起来一致。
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
        kind: 'timezone',
        labelKey: 'widget.clock.timezone',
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
    hasDetail: true,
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
          { value: '', labelKey: 'widget.trending.automatic' },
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
]

/** 按类型快速查找。 */
const BY_TYPE = new Map<WidgetType, WidgetDefinition>(WIDGET_REGISTRY.map((definition) => [definition.type, definition]))

export function getWidgetDefinition(type: WidgetType): WidgetDefinition | undefined {
  return BY_TYPE.get(type)
}

/** 某分类下的组件，保持注册表顺序。 */
export function widgetsByCategory(category: WidgetCategory): WidgetDefinition[] {
  return WIDGET_REGISTRY.filter((definition) => definition.category === category)
}

/** 构造某类型的默认配置，并应用指定尺寸。 */
export function createDefaultConfig(type: WidgetType): Record<string, unknown> {
  switch (type) {
    case 'stickyNote':
      return { widgetType: type, content: '', color: 'yellow' }
    case 'countdown':
      return {
        widgetType: type,
        eventName: '',
        // 原实现的默认范围：30 天后。
        targetDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
      }
    case 'weather':
      return { widgetType: type, city: '', unit: 'C' }
    case 'clock':
      return { widgetType: type, timezone: '' }
    case 'githubTrending':
      return { widgetType: type, language: '', since: '' }
    default:
      return { widgetType: type }
  }
}

/** 该类型是否支持此尺寸。 */
export function supportsSize(type: WidgetType, size: WidgetSize): boolean {
  return BY_TYPE.get(type)?.sizes.includes(size) ?? false
}
