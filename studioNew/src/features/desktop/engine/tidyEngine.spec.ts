import { describe, expect, it } from 'vitest'
import type { DesktopItem } from '@/domain/desktop'
import { itemSpan, sameOrder, tidyPage } from './tidyEngine'

const link = (id: string): DesktopItem => ({ id, type: 'link', title: id, url: `https://${id}.test` })
const widget = (id: string, widgetSize: DesktopItem['widgetSize']): DesktopItem => ({
  id, type: 'widget', title: id, widgetType: 'clock', widgetSize,
})

describe('tidyPage', () => {
  it('puts large items first and preserves the order within each size', () => {
    const items = [link('a'), widget('tall', 'tall'), link('b'), widget('medium', 'medium'), link('c')]
    expect(tidyPage(items).map(({ id }) => id)).toEqual(['tall', 'medium', 'a', 'b', 'c'])
  })

  it('accounts for sized folders as large items', () => {
    const folder: DesktopItem = {
      id: 'games', type: 'folder', title: 'Games', widgetSize: 'tall', children: [link('x')],
    }
    expect(itemSpan(folder)).toEqual({ cols: 2, rows: 4 })
    expect(tidyPage([link('a'), folder])[0]?.id).toBe('games')
  })

  it('is idempotent and leaves pages with fewer than two items untouched', () => {
    const items = [link('a'), widget('large', 'large'), link('b')]
    const once = tidyPage(items)
    expect(tidyPage(once)).toEqual(once)
    expect(sameOrder(once, tidyPage(once))).toBe(true)

    const single = [link('only')]
    expect(sameOrder(single, tidyPage(single))).toBe(true)
    expect(tidyPage(single)).not.toBe(single)
  })

  it('does not mutate the source page', () => {
    const items = [link('a'), widget('large', 'large')]
    tidyPage(items)
    expect(items.map(({ id }) => id)).toEqual(['a', 'large'])
  })
})
