import { describe, expect, it } from 'vitest'
import type { DesktopItem } from '@/domain/desktop'
import { createGridPlacement, itemSpan } from './gridMetrics'
import { sameOrder, tidyPage } from './tidyEngine'

const link = (id: string): DesktopItem => ({ id, type: 'link', title: id, url: `https://${id}.test` })
const widget = (id: string, widgetSize: DesktopItem['widgetSize']): DesktopItem => ({
  id, type: 'widget', title: id, widgetType: 'clock', widgetSize,
})

describe('tidyPage', () => {
  it('fills earlier gaps in icon order and keeps widgets and large folders in their original cells', () => {
    const folder: DesktopItem = {
      id: 'games', type: 'folder', title: 'Games', widgetSize: 'tall', children: [link('x')],
    }
    const items = [link('a'), link('b'), link('c'), folder, link('d'), widget('wide', 'large'), link('e')]
    const tidy = tidyPage(items, 4)
    expect(tidy.map(({ id }) => id)).toEqual(['a', 'b', 'c', 'd', 'games', 'e', 'wide'])
    const positions = (page: DesktopItem[]) => {
      const grid = createGridPlacement(4)
      const result = new Map(page.map((item) => [item.id, grid.place(itemSpan(item))]))
      return [result.get('games'), result.get('wide')]
    }
    expect(positions(tidy)).toEqual(positions(items))
    expect(sameOrder(tidy, tidyPage(tidy, 4))).toBe(true)
  })

  it('is idempotent and leaves pages with fewer than two items untouched', () => {
    const items = [link('a'), widget('large', 'large'), link('b')]
    const once = tidyPage(items, 4)
    expect(tidyPage(once, 4)).toEqual(once)
    expect(sameOrder(once, tidyPage(once, 4))).toBe(true)

    const single = [link('only')]
    expect(sameOrder(single, tidyPage(single, 4))).toBe(true)
    expect(tidyPage(single, 4)).not.toBe(single)
  })

  it('does not mutate the source page', () => {
    const items = [link('a'), widget('large', 'large')]
    tidyPage(items, 4)
    expect(items.map(({ id }) => id)).toEqual(['a', 'large'])
  })
})
