import { describe, expect, it } from 'vitest';
import type { DesktopItem } from '@/domain/desktop';
import { buildWidgetSizeMenu, widgetSizeFromMenuId } from './widgetSizeMenu';

const t = (key: string) => key;

const widget = (widgetType: string, widgetSize?: string): DesktopItem => ({
  id: 'widget-clock-1',
  type: 'widget',
  title: 'Clock',
  widgetType: widgetType as DesktopItem['widgetType'],
  widgetSize: widgetSize as DesktopItem['widgetSize'],
});

describe('buildWidgetSizeMenu', () => {
  it('为多尺寸组件生成尺寸分组，并勾选当前尺寸', () => {
    const [group] = buildWidgetSizeMenu(widget('clock', 'small'), t);
    const entries = group?.grid ?? [];

    expect(entries.map((entry) => entry.id)).toEqual(['size:mini', 'size:small', 'size:medium']);
    expect(entries.map((entry) => entry.label)).toEqual(['1x1', '2x1', '2x2']);
    expect(group?.label).toBe('widget.gallery.size');
    expect(group?.divider).toBe(true);
    expect(entries.find((entry) => entry.checked)?.id).toBe('size:small');
  });

  it('缺少 widgetSize 时勾选默认尺寸', () => {
    const [group] = buildWidgetSizeMenu(widget('clock'), t);
    expect(group?.grid?.find((entry) => entry.checked)?.id).toBe('size:medium');
  });

  it('单尺寸组件与 non-widget 不显示尺寸分组', () => {
    expect(buildWidgetSizeMenu(widget('weatherDetails'), t)).toEqual([]);
    expect(
      buildWidgetSizeMenu(
        { id: 'link-1', type: 'link', title: 'Link', url: 'https://example.com' },
        t,
      ),
    ).toEqual([]);
  });

  it('不再为计算器提供 1×1 尺寸菜单', () => {
    expect(buildWidgetSizeMenu(widget('calculator', 'small'), t)).toEqual([]);
    expect(widgetSizeFromMenuId('size:mini', widget('calculator', 'small'))).toBeNull();
  });
});

describe('folder sizes', () => {
  const folder = (widgetSize?: string): DesktopItem => ({
    id: 'folder-1',
    type: 'folder',
    title: 'Games',
    widgetSize: widgetSize as DesktopItem['widgetSize'],
  });

  it('文件夹提供 1×1 与五种尺寸，1×1 用 reset 表示', () => {
    const [group] = buildWidgetSizeMenu(folder(), t);
    const entries = group?.grid ?? [];
    expect(entries.map((entry) => entry.id)).toEqual([
      'size:reset',
      'size:slim',
      'size:small',
      'size:medium',
      'size:portrait',
      'size:tall',
    ]);
    expect(entries.map((entry) => entry.label)).toEqual(['1x1', '1x2', '2x1', '2x2', '2x3', '2x4']);
    expect(entries[0]?.checked).toBe(true);
    expect(entries.find((entry) => entry.id === 'size:portrait')?.checked).toBe(false);
    expect(
      buildWidgetSizeMenu(folder('portrait'), t)[0]?.grid?.find((entry) => entry.checked)?.id,
    ).toBe('size:portrait');
  });

  it('解析文件夹尺寸，reset 不解析为组件尺寸', () => {
    expect(widgetSizeFromMenuId('size:slim', folder())).toBe('slim');
    expect(widgetSizeFromMenuId('size:portrait', folder())).toBe('portrait');
    expect(widgetSizeFromMenuId('size:reset', folder())).toBeNull();
    expect(widgetSizeFromMenuId('size:large', folder())).toBeNull();
  });
});

describe('widgetSizeFromMenuId', () => {
  it('解析合法尺寸', () => {
    expect(widgetSizeFromMenuId('size:mini', widget('clock'))).toBe('mini');
    expect(widgetSizeFromMenuId('size:large', widget('weiboHot'))).toBe('large');
  });

  it('非法尺寸或组件不支持的尺寸返回 null', () => {
    expect(widgetSizeFromMenuId('edit', widget('clock'))).toBeNull();
    expect(widgetSizeFromMenuId('size:large', widget('clock'))).toBeNull();
    expect(widgetSizeFromMenuId('size:mini', widget('stickyNote', 'small'))).toBeNull();
    expect(
      widgetSizeFromMenuId('size:small', {
        id: 'l',
        type: 'link',
        title: 'L',
        url: 'https://example.com',
      }),
    ).toBeNull();
  });
});
