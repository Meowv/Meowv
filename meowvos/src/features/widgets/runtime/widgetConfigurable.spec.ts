import { describe, expect, it } from 'vitest';
import type { DesktopItem } from '@/domain/desktop';
import type { WidgetType } from '@/domain/widget';
import { isWidgetConfigurable } from './widgetConfigurable';

const widget = (widgetType: WidgetType): DesktopItem => ({
  id: `widget-${widgetType}`,
  type: 'widget',
  title: widgetType,
  widgetType,
});

const nonConfigurableWidgets: WidgetType[] = ['calendar', 'calculator', 'weiboHot', 'radio'];
const configurableWidgets: WidgetType[] = ['countdown', 'weather', 'clock'];

describe('isWidgetConfigurable', () => {
  it('无可编辑配置的组件不可配置', () => {
    for (const type of nonConfigurableWidgets) {
      expect(isWidgetConfigurable(widget(type))).toBe(false);
    }
  });

  it('有可编辑配置的组件可配置', () => {
    for (const type of configurableWidgets) {
      expect(isWidgetConfigurable(widget(type))).toBe(true);
    }
  });

  it('音乐只有中尺寸可选择样式，旧尺寸按中尺寸恢复', () => {
    expect(isWidgetConfigurable({ ...widget('music'), widgetSize: 'small' })).toBe(true);
    expect(isWidgetConfigurable({ ...widget('music'), widgetSize: 'medium' })).toBe(true);
    expect(isWidgetConfigurable({ ...widget('music'), widgetSize: 'large' })).toBe(false);
  });

  it('缺少 widgetType 或非组件返回 false', () => {
    expect(isWidgetConfigurable({ ...widget('clock'), widgetType: undefined })).toBe(false);
    expect(
      isWidgetConfigurable({
        id: 'link-1',
        type: 'link',
        title: 'Link',
        url: 'https://example.com',
      }),
    ).toBe(false);
    expect(isWidgetConfigurable({ id: 'folder-1', type: 'folder', title: 'Folder' })).toBe(false);
  });
});
