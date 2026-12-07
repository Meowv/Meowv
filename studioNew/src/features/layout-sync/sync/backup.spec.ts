import { expect, it } from 'vitest'
import { createDefaultLayout } from '@/features/desktop'
import { readLayoutBackup } from './backup'

it('upgrades mini calculator tiles and leaves small ones unchanged', () => {
  const tiles = ['mini', 'small'].map(widgetSize => ({
    id: widgetSize, type: 'widget', title: 'Calculator', widgetType: 'calculator', widgetSize,
  }))
  expect(readLayoutBackup({ layout: { pages: [tiles] } })).toMatchObject({
    layout: { pages: [[{ ...tiles[0], widgetSize: 'small' }, tiles[1]]] },
  })
  expect(readLayoutBackup({ layout: { pages: [[{ ...tiles[0], widgetType: 'stickyNote' }]] } }))
    .toMatchObject({ errorPath: 'layout.pages[0][0].widgetSize' })
})

it('round-trips all countdown sizes, calendar dates and configurations with no target yet', () => {
  const widget = { id: 'countdown', type: 'widget', title: '倒计时', widgetType: 'countdown', widgetOpacity: 45 }
  const config = { widgetType: 'countdown', targetDate: '2026-12-26T16:00:00.000Z', eventName: '😀'.repeat(40) }
  const layout = { pages: [[
    { ...widget, widgetSize: 'mini', widgetConfig: config },
    { ...widget, id: 'legacy', widgetSize: 'small', widgetConfig: { ...config, targetDate: '2026-12-27' } },
    { ...widget, id: 'unset', widgetSize: 'medium' },
  ]] }
  expect(readLayoutBackup(JSON.parse(JSON.stringify({ layout })))).toMatchObject({ layout })
  for (const [field, value] of [['targetDate', '2026-02-29'], ['eventName', '😀'.repeat(41)]]) {
    expect(readLayoutBackup({ layout: { pages: [[{ ...widget, widgetConfig: { ...config, [field!]: value } }]] } }))
      .toEqual({ errorPath: `layout.pages[0][0].widgetConfig.${field}` })
  }
})

it('round-trips a mini clock with its independent time zone', () => {
  const layout = { pages: [[{
    id: 'clock', type: 'widget', title: '时钟', widgetType: 'clock', widgetSize: 'mini',
    widgetConfig: { widgetType: 'clock', timezone: 'Asia/Tokyo' },
  }]] }
  expect(readLayoutBackup(JSON.parse(JSON.stringify({ layout })))).toMatchObject({ layout })
})

it('round-trips a current desktop backup with widget configuration', () => {
  const layout = createDefaultLayout()
  const payload = JSON.parse(JSON.stringify({ layout, exported_at: new Date().toISOString() }))
  const restored = readLayoutBackup(payload)
  expect(restored).toMatchObject({ layout })
  expect('itemCount' in restored && restored.itemCount).toBeGreaterThan(0)
})

it('rejects old containers, unsafe URLs and malformed widget configs before applying a backup', () => {
  expect(readLayoutBackup({ items: [] })).toHaveProperty('errorPath')
  expect(readLayoutBackup({ layout: { pages: [[]], dock: [] } })).toHaveProperty('errorPath')
  const item = { id: 'a', type: 'link', title: 'A', url: 'javascript:alert(1)' }
  expect(readLayoutBackup({ layout: { pages: [[item]] } })).toHaveProperty('errorPath', 'layout.pages[0][0].url')
  const widget = { id: 'a', type: 'widget', title: 'Note', widgetType: 'stickyNote',
    widgetConfig: { widgetType: 'stickyNote', content: { bad: true } } }
  expect(readLayoutBackup({ layout: { pages: [[widget]] } })).toHaveProperty('errorPath', 'layout.pages[0][0].widgetConfig')
})

it('preserves top-level grid positions and rejects invalid or nested positions', () => {
  const icon = { id: 'a', type: 'link', title: 'A', url: 'https://example.test', position: { col: 4, row: 6 } }
  const layout = { pages: [[icon]] }
  expect(readLayoutBackup({ layout })).toMatchObject({ layout })
  expect(readLayoutBackup({ layout: { pages: [[{ ...icon, position: { col: -1, row: 0 } }]] } }))
    .toEqual({ errorPath: 'layout.pages[0][0].position' })
  const folder = { id: 'folder', title: 'Folder', type: 'folder', children: [icon] }
  expect(readLayoutBackup({ layout: { pages: [[folder]] } }))
    .toEqual({ errorPath: 'layout.pages[0][0].children[0].position' })
})

it('restores both legacy city names and selected weather locations from a backup', () => {
  const widget = { id: 'weather', type: 'widget', title: '天气', widgetType: 'weather', widgetSize: 'large' }
  const legacy = { ...widget, widgetConfig: { widgetType: 'weather', city: 'Paris', unit: 'C' } }
  const location = { id: 2, name: 'Paris', admin1: 'Texas', latitude: 33.66, longitude: -95.56 }
  const manual = { ...legacy, id: 'manual', widgetConfig: { ...legacy.widgetConfig, locationMode: 'manual', location } }
  const layout = { pages: [[legacy, manual]] }
  expect(readLayoutBackup(JSON.parse(JSON.stringify({ layout })))).toMatchObject({ layout })
  expect(readLayoutBackup({ layout: { pages: [[{
    ...manual, widgetConfig: { ...manual.widgetConfig, location: { ...location, longitude: 200 } },
  }]] } })).toEqual({ errorPath: 'layout.pages[0][0].widgetConfig.location' })
})

it('restores a mini calendar and a saved 2×2 date style', () => {
  const mini = { id: 'mini', type: 'widget', title: '日历', widgetType: 'calendar', widgetSize: 'mini' }
  const date = { ...mini, id: 'date', widgetSize: 'medium', widgetConfig: { widgetType: 'calendar', variant: 'date' } }
  const layout = { pages: [[mini, date]] }
  expect(readLayoutBackup(JSON.parse(JSON.stringify({ layout })))).toMatchObject({ layout })
})
