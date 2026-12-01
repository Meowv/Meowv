import { describe, expect, it } from 'vitest'
import type { DesktopItem, WidgetType } from '@/types/desktop'
import { canEditItem, isWidgetConfigurable } from './widgetConfigurable'

const widget = (widgetType: WidgetType): DesktopItem => ({
  id: `widget-${widgetType}`,
  type: 'widget',
  title: widgetType,
  widgetType,
})

const noConfigWidgets: WidgetType[] = ['calendar', 'calculator', 'bilibiliHot', 'weiboHot']
const configurableWidgets: WidgetType[] = ['clock', 'countdown', 'weather', 'stickyNote', 'githubTrending']

describe('isWidgetConfigurable', () => {
  it('无配置字段的组件不可配置', () => {
    for (const type of noConfigWidgets) {
      expect(isWidgetConfigurable(widget(type))).toBe(false)
    }
  })

  it('有配置字段的组件可配置', () => {
    for (const type of configurableWidgets) {
      expect(isWidgetConfigurable(widget(type))).toBe(true)
    }
  })

  it('缺少 widgetType 或非组件返回 false', () => {
    expect(isWidgetConfigurable({ ...widget('clock'), widgetType: undefined })).toBe(false)
    expect(isWidgetConfigurable({ id: 'link-1', type: 'link', title: 'Link', url: 'https://example.com' })).toBe(false)
    expect(isWidgetConfigurable({ id: 'folder-1', type: 'folder', title: 'Folder' })).toBe(false)
  })
})

describe('canEditItem', () => {
  it('无配置字段的组件不显示编辑项', () => {
    for (const type of noConfigWidgets) {
      expect(canEditItem(widget(type))).toBe(false)
    }
  })

  it('有配置字段的组件仍显示编辑项', () => {
    for (const type of configurableWidgets) {
      expect(canEditItem(widget(type))).toBe(true)
    }
  })

  it('链接与文件夹可编辑，系统应用不可编辑', () => {
    expect(canEditItem({ id: 'link-1', type: 'link', title: 'Link', url: 'https://example.com' })).toBe(true)
    expect(canEditItem({ id: 'folder-1', type: 'folder', title: 'Folder' })).toBe(true)
    expect(canEditItem({ id: 'app-1', type: 'app', title: 'App' })).toBe(false)
  })
})
