import { describe, expect, it } from 'vitest'
import {
  WIDGET_CATEGORIES,
  WIDGET_REGISTRY,
  createDefaultConfig,
  getWidgetDefinition,
  supportsSize,
  widgetsByCategory,
} from '../registry/widgetRegistry'
import { WIDGET_SIZES, type WidgetType } from '@/types/desktop'

/**
 * Registry tests.
 *
 * The acceptance criterion for Phase 3 is "the registry contains exactly 15 types". That is asserted
 * literally, together with the per-type size lists transcribed from `AddWidgetModal.tsx`, because a
 * quietly-added type or a size the original never offered would both change the layout language.
 */

/** Sizes each type really supports, from docs/baseline/behavior.md §2. */
const EXPECTED_SIZES: Record<WidgetType, string[]> = {
  calendar: ['small', 'medium'],
  clock: ['small', 'medium'],
  countdown: ['small', 'medium'],
  weather: ['small', 'medium'],
  stock: ['small', 'medium'],
  exchangeRate: ['small', 'medium'],
  systemMonitor: ['small', 'medium'],
  itTools: ['small'],
  stickyNote: ['small', 'medium'],
  calculator: ['small'],
  githubTrending: ['medium', 'large', 'tall', 'xlarge'],
  bilibiliHot: ['medium', 'large', 'tall', 'xlarge'],
  xiaohongshuHot: ['medium', 'large', 'tall', 'xlarge'],
  weiboHot: ['medium', 'large', 'tall', 'xlarge'],
  bbcNews: ['medium', 'large', 'tall', 'xlarge'],
}

describe('WIDGET_REGISTRY', () => {
  it('contains exactly the 15 retained types', () => {
    expect(WIDGET_REGISTRY).toHaveLength(15)
    expect(WIDGET_REGISTRY.map((definition) => definition.type).sort()).toEqual(Object.keys(EXPECTED_SIZES).sort())
  })

  it('does not contain aiAgent or any AI type', () => {
    const types = WIDGET_REGISTRY.map((definition) => definition.type as string)
    for (const banned of ['aiAgent', 'ai', 'aiAssistant', 'mcp']) {
      expect(types, banned).not.toContain(banned)
    }
  })

  it('declares the real supported sizes for every type', () => {
    for (const definition of WIDGET_REGISTRY) {
      expect(definition.sizes, definition.type).toEqual(EXPECTED_SIZES[definition.type])
    }
  })

  it('only declares sizes that the grid understands', () => {
    for (const definition of WIDGET_REGISTRY) {
      for (const size of definition.sizes) {
        expect(WIDGET_SIZES, `${definition.type}/${size}`).toContain(size)
      }
    }
  })

  it('offers a default size that the type actually supports', () => {
    for (const definition of WIDGET_REGISTRY) {
      expect(definition.sizes, definition.type).toContain(definition.defaultSize)
    }
  })

  it('gives every type a category, icon and translation key', () => {
    const categoryIds = WIDGET_CATEGORIES.map((category) => category.id)
    for (const definition of WIDGET_REGISTRY) {
      expect(categoryIds, definition.type).toContain(definition.category)
      expect(definition.icon, definition.type).not.toBe('')
      expect(definition.labelKey, definition.type).toMatch(/^widget\./)
    }
  })

  it('places every type in exactly one category listing', () => {
    const all = WIDGET_CATEGORIES.flatMap((category) => widgetsByCategory(category.id))
    expect(all).toHaveLength(15)
    expect(new Set(all.map((definition) => definition.type)).size).toBe(15)
  })

  it('marks the four categories from the original picker', () => {
    expect(WIDGET_CATEGORIES.map((category) => category.id)).toEqual(['datetime', 'life', 'productivity', 'news'])
    expect(widgetsByCategory('datetime')).toHaveLength(3)
    expect(widgetsByCategory('life')).toHaveLength(3)
    expect(widgetsByCategory('productivity')).toHaveLength(4)
    expect(widgetsByCategory('news')).toHaveLength(5)
  })

  it('gives each remote widget a data source and each local one none', () => {
    for (const definition of WIDGET_REGISTRY) {
      expect(['local', 'remote', 'platform']).toContain(definition.source)
    }
    expect(getWidgetDefinition('weather')?.source).toBe('remote')
    expect(getWidgetDefinition('clock')?.source).toBe('local')
    expect(getWidgetDefinition('systemMonitor')?.source).toBe('platform')
  })

  it('looks up by type and returns undefined for unknown input', () => {
    expect(getWidgetDefinition('weiboHot')?.labelKey).toBe('widget.weiboHot')
    expect(getWidgetDefinition('nope' as WidgetType)).toBeUndefined()
  })

  it('answers size support consistently with the size list', () => {
    expect(supportsSize('itTools', 'small')).toBe(true)
    // The original never offered a larger IT tools tile.
    expect(supportsSize('itTools', 'medium')).toBe(false)
    expect(supportsSize('githubTrending', 'tall')).toBe(true)
    expect(supportsSize('githubTrending', 'small')).toBe(false)
  })
})

describe('createDefaultConfig', () => {
  it('always sets the discriminator', async () => {
    const { WIDGET_TYPES } = await import('@/types/desktop')
    for (const type of WIDGET_TYPES) {
      expect(createDefaultConfig(type).widgetType, type).toBe(type)
    }
  })

  it('gives a sticky note an empty body and a colour', () => {
    expect(createDefaultConfig('stickyNote')).toMatchObject({ widgetType: 'stickyNote', content: '', color: 'blue' })
  })

  it('gives a countdown a target roughly 30 days out', () => {
    const config = createDefaultConfig('countdown') as { targetDate: string }
    const days = (new Date(config.targetDate).getTime() - Date.now()) / 86_400_000
    expect(days).toBeGreaterThan(29)
    expect(days).toBeLessThan(31)
  })

  it('gives weather a unit and an empty city (auto-detect)', () => {
    expect(createDefaultConfig('weather')).toMatchObject({ city: '', unit: 'C' })
  })

  it('starts stock and exchange widgets with no selections', () => {
    expect(createDefaultConfig('stock')).toMatchObject({ watchlist: [] })
    expect(createDefaultConfig('exchangeRate')).toMatchObject({ pairs: [] })
  })

  it('defaults GitHub trending to daily across all languages', () => {
    expect(createDefaultConfig('githubTrending')).toMatchObject({ language: '', since: 'daily' })
  })
})
