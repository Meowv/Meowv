import { describe, expect, it } from 'vitest'
import type { DesktopItem } from '@/domain/desktop'
import { buildWidgetSizeMenu, widgetSizeFromMenuId } from './widgetSizeMenu'

const t = (key: string) => key

const widget = (widgetType: string, widgetSize?: string): DesktopItem => ({
  id: 'widget-clock-1',
  type: 'widget',
  title: 'Clock',
  widgetType: widgetType as DesktopItem['widgetType'],
  widgetSize: widgetSize as DesktopItem['widgetSize'],
})

describe('buildWidgetSizeMenu', () => {
  it('为多尺寸组件生成尺寸分组，并勾选当前尺寸', () => {
    const entries = buildWidgetSizeMenu(widget('clock', 'small'), t)

    expect(entries.map((entry) => entry.id)).toEqual(['size:small', 'size:medium'])
    expect(entries[0]?.groupLabel).toBe('widget.gallery.size')
    expect(entries[0]?.divider).toBe(true)
    expect(entries[0]?.checked).toBe(true)
    expect(entries[1]?.checked).toBe(false)
    expect(entries[1]?.groupLabel).toBeUndefined()
  })

  it('缺少 widgetSize 时勾选默认尺寸', () => {
    const entries = buildWidgetSizeMenu(widget('clock'), t)
    expect(entries.find((entry) => entry.checked)?.id).toBe('size:medium')
  })

  it('单尺寸组件与 non-widget 不显示尺寸分组', () => {
    expect(buildWidgetSizeMenu(widget('calculator'), t)).toEqual([])
    expect(buildWidgetSizeMenu({ id: 'link-1', type: 'link', title: 'Link', url: 'https://example.com' }, t)).toEqual([])
  })
})

describe('folder sizes', () => {
  const folder = (widgetSize?: string): DesktopItem => ({
    id: 'folder-1',
    type: 'folder',
    title: 'Games',
    widgetSize: widgetSize as DesktopItem['widgetSize'],
  })

  it('文件夹提供 1×1 与五种尺寸，1×1 用 reset 表示', () => {
    const entries = buildWidgetSizeMenu(folder(), t)
    expect(entries.map((entry) => entry.id)).toEqual([
      'size:reset', 'size:small', 'size:slim', 'size:medium', 'size:portrait', 'size:tall',
    ])
    expect(entries[0]?.checked).toBe(true)
    expect(entries[0]?.divider).toBe(true)
    expect(entries.find((entry) => entry.id === 'size:portrait')?.checked).toBe(false)
    expect(buildWidgetSizeMenu(folder('portrait'), t).find((entry) => entry.checked)?.id).toBe('size:portrait')
  })

  it('解析文件夹尺寸，reset 不解析为组件尺寸', () => {
    expect(widgetSizeFromMenuId('size:slim', folder())).toBe('slim')
    expect(widgetSizeFromMenuId('size:portrait', folder())).toBe('portrait')
    expect(widgetSizeFromMenuId('size:reset', folder())).toBeNull()
    expect(widgetSizeFromMenuId('size:large', folder())).toBeNull()
  })
})

describe('widgetSizeFromMenuId', () => {
  it('解析合法尺寸', () => {
    expect(widgetSizeFromMenuId('size:large', widget('githubTrending'))).toBe('large')
  })

  it('非法尺寸或组件不支持的尺寸返回 null', () => {
    expect(widgetSizeFromMenuId('edit', widget('clock'))).toBeNull()
    expect(widgetSizeFromMenuId('size:large', widget('clock'))).toBeNull()
    expect(widgetSizeFromMenuId('size:small', { id: 'l', type: 'link', title: 'L', url: 'https://example.com' })).toBeNull()
  })
})
