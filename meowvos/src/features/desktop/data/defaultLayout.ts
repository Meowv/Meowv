import type { DesktopItem, DesktopLayout, DesktopPosition, WidgetSize } from '@/domain/desktop';
import type { WidgetConfig, WidgetType } from '@/domain/widget';

function widget(
  id: string,
  title: string,
  widgetType: WidgetType,
  widgetSize: WidgetSize,
  options: { position?: DesktopPosition; config?: WidgetConfig } = {},
): DesktopItem {
  const item: DesktopItem = {
    id,
    type: 'widget',
    title,
    widgetType,
    widgetSize,
    widgetConfig: (options.config ?? { widgetType }) as DesktopItem['widgetConfig'],
  };
  if (options.position) item.position = options.position;
  return item;
}

function link(
  id: string,
  title: string,
  url: string,
  position?: DesktopPosition,
  icon = '',
): DesktopItem {
  const item: DesktopItem = { id, type: 'link', title, url, icon };
  if (position) item.position = position;
  return item;
}

// Only used for new or explicitly reset desktops. Saved layouts are read as stored.
const DEFAULT_PAGES: DesktopItem[][] = [
  [
    widget('widget-weather-default', 'Weather', 'weather', 'large', {
      position: { col: 0, row: 0 },
    }),
    widget('widget-calendar-default', 'Calendar', 'calendar', 'medium', {
      position: { col: 4, row: 0 },
      config: { widgetType: 'calendar', variant: 'date' },
    }),
    widget('widget-music-default', 'Music', 'music', 'large', {
      position: { col: 6, row: 0 },
      config: { widgetType: 'music', variant: 'artwork' },
    }),
    widget('widget-clock-default', 'Clock', 'clock', 'small', {
      position: { col: 0, row: 2 },
    }),
    link(
      'default-blog',
      '阿星𝑷𝒍𝒖𝒔',
      'https://meowv.com/blog/',
      { col: 2, row: 2 },
      'https://meowv.com/favicon.png',
    ),
    link(
      'default-zitie',
      '字帖生成',
      'https://meowv.com/zitie/',
      { col: 3, row: 2 },
      'https://meowv.com/zitie/icon.png',
    ),
    link('default-chatgpt', 'ChatGPT', 'https://chatgpt.com', { col: 4, row: 2 }),
    link('default-gemini', 'Gemini', 'https://gemini.google.com', { col: 5, row: 2 }),
    link('default-deepseek', 'DeepSeek', 'https://chat.deepseek.com', { col: 6, row: 2 }),
    link('default-claude', 'Claude', 'https://claude.ai', { col: 7, row: 2 }),
    widget('widget-wooden-fish-default', 'WoodenFish', 'woodenFish', 'medium', {
      position: { col: 8, row: 2 },
    }),
  ],
  [
    widget('widget-weibo-hot-default', 'WeiboHot', 'weiboHot', 'large', {
      position: { col: 0, row: 0 },
    }),
    widget('widget-poetry-default', 'Poetry', 'poetry', 'large', {
      position: { col: 6, row: 0 },
      config: { widgetType: 'poetry', variant: 'plain', refresh: 'period' },
    }),
  ],
];

export function createDefaultLayout(): DesktopLayout {
  return { pages: structuredClone(DEFAULT_PAGES) };
}
