import { expect, it } from 'vitest'
import { createDefaultLayout } from '@/features/desktop/data/defaultLayout'
import { readLayoutBackup } from './backup'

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
